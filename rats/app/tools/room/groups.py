"""Which runtime material every source primitive belongs to, and how much light map each deserves."""

# atlas 0: walls, ceiling, joinery, mouldings, books: flat projections packed as rectangles. atlas 1: floor and furniture, unwrapped.
GROUPS = {
    'wall': dict(atlas=0), 'moulding': dict(atlas=0), 'joinery': dict(atlas=0), 'print': dict(atlas=0),
    'floor': dict(atlas=1), 'rug': dict(atlas=1), 'wood': dict(atlas=1), 'velvet': dict(atlas=1), 'sheet': dict(atlas=1),
    'pillow': dict(atlas=1), 'blanket': dict(atlas=1), 'weave': dict(atlas=1), 'marble': dict(atlas=1), 'lacquer': dict(atlas=1),
    'black': dict(atlas=1), 'table': dict(atlas=1),
}
LAMPS = ('lamp_pendant', 'lamp_ceiling', 'lamp_vanity')
# Not light-mapped: emitters, cloth that moves, mirrors and screens, bare metal (it only reflects) and the laptop's small keys.
SKIP = LAMPS + ('gold', 'laptop', 'curtain', 'sheer', 'mirror', 'tvglass', 'screen')

BY_MAT = {
    'g_wall and roof': 'wall', 'g_Molding': 'moulding', 'g_white': 'joinery', 'g_Floor': 'floor', 'g_Rug': 'rug', 'g_Wood': 'wood',
    'g_Red_Fabric': 'velvet', 'g_Glold': 'gold', 'g_TV steel': 'gold', 'g_FABRIC_1_FRONT_1119.001': 'sheet', 'g_Blanket': 'blanket',
    'g_Vail': 'weave', 'g_black marble': 'marble', 'g_White': 'lacquer', 'g_Black': 'black', 'g_TV frame': 'black', 'g_TV glass': 'tvglass',
    'g_Curtain.001': 'curtain', 'g_Mirror': 'mirror', 'g_Roof light round': 'lamp_ceiling',
    'laptop14_body.001_Baked': 'laptop', 'laptop14_screen.001_Baked': 'screen', 'wooden_table_02': 'table',
}


def group_of(p):
    n, m = p['node'], p['mat']
    if m == 'g_Little light':
        return {'Circle.007': 'lamp_vanity', 'Hanging light': 'lamp_pendant'}.get(n, 'lamp_ceiling')
    if n == 'curtain 1':
        return 'sheer'
    if n == 'Scene N.005':
        return 'pillow'
    if m.startswith('g_book') or m.startswith('g_magazine'):
        return 'print'
    return BY_MAT[m]


def density_of(p):
    """Texels per metre relative to the rest of the atlas: what the player sees from close up gets more."""
    n, m = p['node'], p['mat']
    if m == 'wooden_table_02': return 1.6
    if m == 'g_Floor': return 0.8
    if m in ('g_wall and roof',): return 0.7
    if n in ('Roof', 'roof cornic', 'top cornic'): return 0.8
    if m.startswith('g_book') or m.startswith('g_magazine'): return 1.6
    if m == 'g_Red_Fabric': return 0.8
    if m == 'g_Black': return 0.7
    return 1.0
