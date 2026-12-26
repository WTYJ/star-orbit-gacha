/**
 * 各款内置游戏专属机制插件的统一注册入口。
 * 具体实现按游戏拆分至 `src/plugins/games/*.ts`，新增游戏时只需新增独立文件并在此引入。
 */
import './games/arknights';
import './games/hsr';
import './games/zzz';
import './games/endfield';
import './games/nte';
import './games/silverpalace';

export { starLinkSlotSelectionKey } from './games/hsr';
