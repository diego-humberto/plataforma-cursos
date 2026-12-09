from flask import Blueprint, request, jsonify

from app import db, Course, ModuleFavorite

bp = Blueprint('module_favorites', __name__)


def _favorite_names(course_id):
    rows = (ModuleFavorite.query
            .filter_by(course_id=course_id)
            .order_by(ModuleFavorite.id)
            .all())
    return [row.module_name for row in rows]


@bp.route('/api/courses/<int:course_id>/module-favorites', methods=['GET'])
def get_module_favorites(course_id):
    return jsonify(_favorite_names(course_id))


@bp.route('/api/courses/<int:course_id>/module-favorites', methods=['PUT'])
def set_module_favorite(course_id):
    """Marca/desmarca um módulo como favorito e devolve a lista atualizada.

    O nome vai no corpo (e não na URL) porque é o nome da pasta: pode ter
    acento, barra e outros caracteres.
    """
    Course.query.get_or_404(course_id)
    data = request.get_json(silent=True) or {}
    module_name = data.get('module_name')
    if not isinstance(module_name, str) or not module_name.strip():
        return jsonify({'error': 'module_name is required'}), 400

    existing = ModuleFavorite.query.filter_by(course_id=course_id, module_name=module_name).first()
    if data.get('favorite', True):
        if not existing:
            db.session.add(ModuleFavorite(course_id=course_id, module_name=module_name))
    elif existing:
        db.session.delete(existing)
    db.session.commit()
    return jsonify(_favorite_names(course_id))
