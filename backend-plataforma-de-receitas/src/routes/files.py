from flask import Blueprint, request, jsonify, send_file, send_from_directory, current_app
import os
import subprocess
import shutil
import threading
import time

from video_utils import open_video

bp = Blueprint('files', __name__)


def _bring_process_window_to_front(pid, timeout=6.0):
    """Traz a janela de um processo para a frente. Necessário porque janelas
    abertas pelo backend (processo em segundo plano) nascem atrás do navegador
    e sem foco — o Windows bloqueia SetForegroundWindow de processos em
    background, então usamos o truque do Alt sintético para liberar."""
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.windll.user32

    found = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def enum_cb(hwnd, _lparam):
        if user32.IsWindowVisible(hwnd):
            wpid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(wpid))
            if wpid.value == pid:
                found.append(hwnd)
        return True

    deadline = time.time() + timeout
    while time.time() < deadline:
        found.clear()
        user32.EnumWindows(enum_cb, 0)
        if found:
            hwnd = found[0]
            # Alt sintético: libera a permissão de SetForegroundWindow
            user32.keybd_event(0xA4, 0, 0, 0)       # VK_LMENU down
            user32.keybd_event(0xA4, 0, 0x0002, 0)  # VK_LMENU up
            user32.ShowWindow(hwnd, 9)              # SW_RESTORE
            user32.SetForegroundWindow(hwnd)
            # Reforço: passa por cima do navegador mesmo se o foco for negado
            SWP_NOMOVE_NOSIZE = 0x0002 | 0x0001
            user32.SetWindowPos(hwnd, -1, 0, 0, 0, 0, SWP_NOMOVE_NOSIZE)  # TOPMOST
            user32.SetWindowPos(hwnd, -2, 0, 0, 0, 0, SWP_NOMOVE_NOSIZE)  # NOTOPMOST
            return
        time.sleep(0.15)


@bp.route('/')
def index():
    return jsonify({'status': 'ok', 'message': 'API running on port 9823'})


@bp.route("/serve-content", methods=['GET'])
def serve_lesson_content():
    path = request.args.get('path')

    if not os.path.exists(path):
        return jsonify({'error': 'Arquivo nao encontrado.'}), 404

    if path.lower().endswith(".ts") or path.lower().endswith(".mkv"):
        open_video(path)
        return send_from_directory("assets", "video-aviso-reproducao.mp4")

    return send_file(path)


@bp.route('/api/open-file', methods=['POST'])
def open_file_externally():
    data = request.get_json(silent=True) or {}
    file_path = data.get('path', '')
    choose_app = bool(data.get('choose_app'))
    app_path = (data.get('app_path') or '').strip()

    if not file_path or not os.path.isfile(file_path):
        return jsonify({'error': 'Arquivo nao encontrado.'}), 404

    # Abrir o diálogo nativo do Windows "Abrir com..." para o usuário
    # escolher com qual programa abrir o arquivo. OpenWith.exe é o diálogo
    # oficial e aceita o caminho como argumento (funciona com espaços e
    # acentos, ao contrário de rundll32 OpenAs_RunDLL).
    if choose_app and os.name == 'nt':
        try:
            openwith = os.path.join(os.environ.get('SystemRoot', r'C:\Windows'), 'System32', 'OpenWith.exe')
            proc = subprocess.Popen([openwith, file_path])
            # Trazer o diálogo para a frente (nasce atrás do navegador)
            threading.Thread(
                target=_bring_process_window_to_front, args=(proc.pid,), daemon=True
            ).start()
            return jsonify({'message': 'Seletor de programa aberto.'})
        except Exception as e:
            return jsonify({'error': f'Nao foi possivel abrir o seletor: {str(e)}'}), 500

    # Programa específico configurado pelo usuário (Configurações)
    if app_path:
        if not os.path.isfile(app_path):
            return jsonify({'error': f'Programa nao encontrado: {app_path}'}), 404
        try:
            subprocess.Popen([app_path, file_path])
            return jsonify({'message': 'Arquivo aberto com sucesso.'})
        except Exception as e:
            return jsonify({'error': f'Nao foi possivel abrir com o programa configurado: {str(e)}'}), 500

    try:
        os.startfile(file_path)
        return jsonify({'message': 'Arquivo aberto com sucesso.'})
    except Exception:
        try:
            subprocess.Popen(['xdg-open', file_path])
            return jsonify({'message': 'Arquivo aberto com sucesso.'})
        except Exception as e:
            return jsonify({'error': f'Nao foi possivel abrir o arquivo: {str(e)}'}), 500


@bp.route('/api/validate-app', methods=['POST'])
def validate_app_path():
    """Valida se um executável existe (usado nas Configurações)."""
    data = request.get_json(silent=True) or {}
    path = (data.get('path') or '').strip().strip('"')
    return jsonify({'exists': bool(path) and os.path.isfile(path)})


@bp.route('/uploads/<filename>')
def uploaded_file(filename):
    return send_from_directory(current_app.config['UPLOAD_FOLDER'], filename)


@bp.route('/uploads/<path:subpath>')
def uploaded_file_subpath(subpath):
    upload_dir = os.path.join(current_app.root_path, 'uploads')
    return send_from_directory(upload_dir, subpath)


@bp.route('/api/open-app', methods=['POST'])
def open_application():
    data = request.get_json(silent=True) or {}
    app_name = data.get('app', '').strip().lower()

    allowed_apps = {'anki': 'anki'}

    if app_name not in allowed_apps:
        return jsonify({'error': f'Aplicativo nao permitido: {app_name}'}), 400

    try:
        exe_path = shutil.which(app_name)
        if exe_path:
            subprocess.Popen([exe_path])
            return jsonify({'message': f'{app_name} aberto com sucesso.'})

        # Fallback: tentar os.startfile no Windows
        try:
            os.startfile(app_name)
            return jsonify({'message': f'{app_name} aberto com sucesso.'})
        except Exception:
            pass

        # Fallback: caminhos comuns do Anki no Windows
        common_paths = [
            os.path.expandvars(r'%LOCALAPPDATA%\Programs\Anki\anki.exe'),
            os.path.expandvars(r'%PROGRAMFILES%\Anki\anki.exe'),
            os.path.expandvars(r'%PROGRAMFILES(x86)%\Anki\anki.exe'),
        ]
        for p in common_paths:
            if os.path.isfile(p):
                subprocess.Popen([p])
                return jsonify({'message': f'{app_name} aberto com sucesso.'})

        return jsonify({'error': 'Anki nao encontrado. Verifique se esta instalado.'}), 404
    except Exception as e:
        return jsonify({'error': f'Erro ao abrir {app_name}: {str(e)}'}), 500
