"""Shared color ramps. Order: outline, shadow, middle, light, highlight."""
from pixel import ramp

TEAMS = {
    'blue': dict(cloth=ramp('#101a3c', '#1f3f92', '#2f66d0', '#5b9bf2', '#a9d6ff'),
                 trim=ramp('#3a2712', '#8a6420', '#d9a63a', '#ffe07a', '#fff6c8'),
                 armor=ramp('#141c34', '#4a5f8c', '#7f9ac4', '#b9d0ec', '#f2f9ff'),
                 cape=ramp('#0d1430', '#182c6b', '#2549a4', '#3f74d8', '#6fa3f0')),
    'red': dict(cloth=ramp('#2c0a14', '#7d1626', '#c62f38', '#ee6452', '#ffb08a'),
                trim=ramp('#2a1c14', '#6d5a4a', '#a8957c', '#dccdb0', '#fff4dc'),
                armor=ramp('#22161c', '#5e4a55', '#94808a', '#cbbcc0', '#fbf2f0'),
                cape=ramp('#22070f', '#5c0f20', '#941f30', '#c43c40', '#e8715c')),
    'king': dict(cloth=ramp('#1c0a34', '#4a1c86', '#7436c2', '#a86ce8', '#dcb4ff'),
                 trim=ramp('#3c2408', '#a06c10', '#efb524', '#ffe56c', '#fffbd0'),
                 armor=ramp('#1c1430', '#584a80', '#8c7cb8', '#c8bce8', '#fdf8ff'),
                 cape=ramp('#22060e', '#6a0f28', '#a81c3c', '#d8445a', '#f58a88')),
    'vip': dict(cloth=ramp('#08281c', '#13693f', '#26a25c', '#62d684', '#c0f8b8'),
                trim=ramp('#3a2712', '#8a6420', '#d9a63a', '#ffe07a', '#fff6c8'),
                armor=ramp('#12261f', '#4c7466', '#83ac9a', '#c0dcca', '#f6fff4'),
                cape=ramp('#062018', '#0e4c34', '#1a7a4c', '#36ac68', '#74d890')),
}
STEEL = ramp('#1b2030', '#56607a', '#8f9db6', '#c9d6e6', '#ffffff')
SKIN = ramp('#4a2418', '#b56a48', '#e8a878', '#ffd0a4', '#ffe8cc')
LEATHER = ramp('#24140e', '#5a3820', '#8a5c34', '#b98650', '#dcb27c')
BOOT = ramp('#1a100c', '#44291a', '#6b442a', '#95663f', '#bd8e5e')
WHITE = ramp('#3c4060', '#9aa2c4', '#d4daec', '#f4f6ff', '#ffffff')
WOOD = ramp('#2a180c', '#6b4220', '#9a6632', '#c89050', '#e8bc80')
HORSE = ramp('#22120c', '#65391f', '#96592f', '#c07f48', '#e0a86c')
MANE = ramp('#140c0a', '#2e1c16', '#4c3024', '#6e4a36', '#8e684c')
# Horse coats and manes by breed. 'royal' is the Kings' own.
COATS = {
    'bay': (HORSE, MANE),
    'cream': (ramp('#3a2814', '#a07840', '#d8b070', '#f4d8a0', '#fff4d4'), ramp('#40301c', '#a89878', '#dcd0b4', '#f8f2e0', '#ffffff')),
    'slate': (ramp('#14161e', '#3c4250', '#626a7c', '#8c96a8', '#c0c8d6'), ramp('#0a0a10', '#1c1e28', '#343846', '#505668', '#747c90')),
    'dapple': (ramp('#262c30', '#6c7c80', '#a0b0b0', '#ccd8d6', '#f4faf8'), ramp('#0c2830', '#1e5866', '#348c98', '#60bcc0', '#a8e8e0')),
    'nightmare': (ramp('#0a0610', '#221830', '#3a2a4c', '#584270', '#7e64a0'), ramp('#3a0808', '#a01c10', '#f05818', '#ffa030', '#ffe880')),
    'royal': (ramp('#383c50', '#9ca4bc', '#cfd6e6', '#f0f4fc', '#ffffff'), TEAMS['king']['cape']),
}
# Enemy riders use bay horses only, so the other sheets need fewer rows.
COAT_TEAMS = {'bay': ('blue', 'red', 'king', 'vip'), 'royal': ('king',), **{coat: ('blue', 'vip') for coat in ('cream', 'slate', 'dapple', 'nightmare')}}
HAIR = {
    'brown': ramp('#1e100a', '#4a2a18', '#744426', '#9c6438', '#c48c54'),
    'blond': ramp('#3c2408', '#a06c20', '#d8a63c', '#f6d470', '#fff2b4'),
    'black': ramp('#0a0a14', '#1e2030', '#343a52', '#545e7c', '#8490ac'),
    'red': ramp('#2c0c08', '#7c2412', '#b8421c', '#e0702c', '#f8a456'),
    'gray': ramp('#24262e', '#626878', '#9298a8', '#c2c8d4', '#eef2f8'),
    'white': ramp('#383c50', '#9ca4bc', '#cfd6e6', '#f0f4fc', '#ffffff'),
    'teal': ramp('#0a2028', '#1c5460', '#2f8490', '#58b4b8', '#a0e4dc'),
}
INK = (18, 16, 30)
