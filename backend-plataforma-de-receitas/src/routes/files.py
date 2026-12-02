from flask import Blueprint, request, jsonify, send_file, send_from_directory, current_app
import os
import subprocess
import shutil
import sys
import threading
import time

from video_utils import open_video

bp = Blueprint('files', __name__)


def _force_foreground(hwnd):
    """Traz uma janela para a frente. Necessário porque janelas abertas pelo
    backend (processo em segundo plano) nascem atrás do navegador e sem foco —
    o Windows bloqueia SetForegroundWindow de processos em background, então
    usamos o truque do Alt sintético para liberar."""
    import ctypes

    user32 = ctypes.windll.user32
    # Alt sintético: libera a permissão de SetForegroundWindow
    user32.keybd_event(0xA4, 0, 0, 0)       # VK_LMENU down
    user32.keybd_event(0xA4, 0, 0x0002, 0)  # VK_LMENU up
    # Só restaura se estiver minimizada: SW_RESTORE numa janela maximizada
    # tiraria ela do modo maximizado
    if user32.IsIconic(hwnd):
        user32.ShowWindow(hwnd, 9)          # SW_RESTORE
    user32.SetForegroundWindow(hwnd)
    # Reforço: passa por cima do navegador mesmo se o foco for negado
    SWP_NOMOVE_NOSIZE = 0x0002 | 0x0001
    user32.SetWindowPos(hwnd, -1, 0, 0, 0, 0, SWP_NOMOVE_NOSIZE)  # TOPMOST
    user32.SetWindowPos(hwnd, -2, 0, 0, 0, 0, SWP_NOMOVE_NOSIZE)  # NOTOPMOST


def _bring_process_window_to_front(pid, timeout=6.0):
    """Espera a janela de um processo aparecer e traz para a frente."""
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
            _force_foreground(found[0])
            return
        time.sleep(0.15)


def _explorer_windows():
    """Janelas visíveis do Explorer ({hwnd: título}), da frente para o fundo."""
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.windll.user32
    windows = {}

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def enum_cb(hwnd, _lparam):
        if user32.IsWindowVisible(hwnd):
            buf = ctypes.create_unicode_buffer(512)
            user32.GetClassNameW(hwnd, buf, 512)
            if buf.value == 'CabinetWClass':
                user32.GetWindowTextW(hwnd, buf, 512)
                windows[hwnd] = buf.value
        return True

    user32.EnumWindows(enum_cb, 0)
    return windows


def _bring_explorer_to_front(known, folder, timeout=4.0):
    """Garante que a janela do Explorer aberta pelo "Mostrar na pasta" fique
    na frente do navegador. `known` são as janelas que já existiam antes."""
    import ctypes

    user32 = ctypes.windll.user32
    names = (folder, os.path.basename(folder))
    start = time.time()
    while time.time() - start < timeout:
        windows = _explorer_windows()
        if user32.GetForegroundWindow() in windows:
            return  # o Explorer veio para a frente sozinho
        # Pequena espera antes de forçar, para não brigar com o próprio Explorer
        if time.time() - start >= 0.5:
            # Janela nova; ou, se a pasta já estava aberta, a que mostra a pasta
            # (o título é o nome ou o caminho da pasta; o Windows 11 acrescenta
            # " – Explorador de Arquivos", com travessão)
            target = next((h for h in windows if h not in known), None) or next(
                (h for h, title in windows.items()
                 if any(title == n or title.startswith((n + ' – ', n + ' - ')) for n in names)),
                None,
            )
            if target:
                _force_foreground(target)
                return
        time.sleep(0.1)


def _reveal_in_explorer(file_path):
    """Abre a pasta do arquivo no Explorer com o arquivo selecionado.

    Usa a API do Shell em vez de `explorer /select,<caminho>`: funciona com
    vírgulas no caminho (comuns nos nomes dos cursos) e com caminhos acima de
    260 caracteres, e reaproveita a janela se a pasta já estiver aberta."""
    import ctypes
    from ctypes import wintypes

    shell32 = ctypes.WinDLL('shell32')
    ole32 = ctypes.WinDLL('ole32')
    # Ponteiros de 64 bits: sem os tipos o ctypes truncaria para int de 32
    shell32.ILCreateFromPathW.argtypes = [wintypes.LPCWSTR]
    shell32.ILCreateFromPathW.restype = ctypes.c_void_p
    shell32.ILFree.argtypes = [ctypes.c_void_p]
    shell32.ILFree.restype = None
    shell32.SHOpenFolderAndSelectItems.argtypes = [
        ctypes.c_void_p, wintypes.UINT, ctypes.c_void_p, wintypes.DWORD]
    shell32.SHOpenFolderAndSelectItems.restype = ctypes.c_long  # HRESULT
    ole32.CoInitialize.argtypes = [ctypes.c_void_p]
    ole32.CoInitialize.restype = ctypes.c_long

    known = set(_explorer_windows())

    # COM por thread: cada requisição do Flask roda numa thread própria
    com_started = ole32.CoInitialize(None) >= 0
    try:
        pidl = shell32.ILCreateFromPathW(file_path)
        if not pidl:
            raise OSError('caminho nao reconhecido pelo Explorer')
        try:
            hr = shell32.SHOpenFolderAndSelectItems(pidl, 0, None, 0)
        finally:
            shell32.ILFree(pidl)
        if hr < 0:
            raise OSError(f'erro do Explorer 0x{hr & 0xFFFFFFFF:08X}')
    finally:
        if com_started:
            ole32.CoUninitialize()

    threading.Thread(
        target=_bring_explorer_to_front,
        args=(known, os.path.dirname(file_path)),
        daemon=True,
    ).start()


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


@bp.route('/api/reveal-file', methods=['POST'])
def reveal_file_in_folder():
    """Abre a pasta do arquivo no gerenciador de arquivos, com ele selecionado
    (para abrir em programas que não aparecem no "Abrir com...")."""
    data = request.get_json(silent=True) or {}
    file_path = data.get('path', '')

    if not file_path or not os.path.isfile(file_path):
        return jsonify({'error': 'Arquivo nao encontrado.'}), 404

    file_path = os.path.normpath(file_path)
    try:
        if os.name == 'nt':
            _reveal_in_explorer(file_path)
        elif sys.platform == 'darwin':
            subprocess.Popen(['open', '-R', file_path])
        else:
            subprocess.Popen(['xdg-open', os.path.dirname(file_path)])
        return jsonify({'message': 'Pasta aberta.'})
    except Exception as e:
        return jsonify({'error': f'Nao foi possivel abrir a pasta: {str(e)}'}), 500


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
