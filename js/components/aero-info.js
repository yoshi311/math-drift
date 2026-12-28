// 純正ウイングがボディと一体で外せない車（番号は data/parts.js の wing の v）：つけても見た目は変えない。性能だけ上がる
export const FIXED_TAIL = { fk8: [1, 2, 3], gryaris: [1, 2, 3], nsx: [1], kpgc10: [1], fc3s: [1], kpgc110: [1], s14: [1], evo9w: [1, 2, 3], s30rb: [1], z33rb: [1], st205: [1, 2, 3], delta: [1, 2, 3] };
// フルカスタムの車：エアロとフェンダーが最初から付いている。重なるので、つけても見た目は変えない
export const FULL_KIT = new Set(['s14', 'evo9w', 's30rb', 'z33rb']);
