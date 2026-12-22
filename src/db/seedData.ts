import type { BookWorkspaceData, EntityKind, ForeshadowStatus } from '@/types/schema';
import { countTipTapWords } from '@/lib/wordCount';

type InlineNode = Record<string, unknown>;

function txt(text: string): InlineNode {
  return { type: 'text', text };
}

function mention(entityId: string, entityKind: EntityKind, label: string): InlineNode {
  return {
    type: 'entityMention',
    attrs: {
      entityId,
      entityKind,
      label,
    },
  };
}

function fsText(
  text: string,
  foreshadowId: string,
  status: ForeshadowStatus,
): InlineNode {
  return {
    type: 'text',
    text,
    marks: [
      {
        type: 'foreshadow',
        attrs: {
          foreshadowId,
          status,
        },
      },
    ],
  };
}

function paragraph(nodes: InlineNode[]): Record<string, unknown> {
  return {
    type: 'paragraph',
    content: nodes,
  };
}

function doc(paragraphs: Record<string, unknown>[]): Record<string, unknown> {
  return {
    type: 'doc',
    content: paragraphs,
  };
}

export function createSeedWorkspaceData(deviceId: string): BookWorkspaceData {
  const now = Date.now();
  const bookId = 'book_tide_and_ash';
  const mapId = 'map_grey_sea';

  const ch1Doc = doc([
    paragraph([
      txt('十月的'),
      mention('ent_loc_1', 'location', '灰港'),
      txt('没有风，海面平静得像一块凝固的铅灰玻璃。'),
      mention('ent_char_1', 'character', '沈渡'),
      txt('站在石砌码头尽头，听见潮水在木桩下发出极轻的啜泣声。'),
    ]),
    paragraph([
      txt('堤岸旁的油灯晃了晃，'),
      mention('ent_char_3', 'character', '老陈'),
      txt('披着蓑衣从雾里走出来，手里提着一盏快要燃尽的煤油灯。“这片海早就死透了，”老船夫嗓音沙哑，“你回来找什么？”'),
    ]),
    paragraph([
      txt('“找一口沉下去的钟。”'),
      mention('ent_char_1', 'character', '沈渡'),
      txt('抬手触碰耳畔，那枚跟随他十年的'),
      fsText(
        '铜铃在无风的夜里轻轻震颤了三下，仿佛回应着海底某处遥远的钟鸣。',
        'fs_1',
        'hinted',
      ),
    ]),
    paragraph([
      mention('ent_char_3', 'character', '老陈'),
      txt('的脸色在昏黄灯光里骤然沉了下去。'),
      fsText(
        '老陈提起十年前那艘“归潮号”时，下意识按住了左袖里一道焦黑的灼痕。',
        'fs_2',
        'planted',
      ),
      txt('沉默良久，他解开缆绳，指了指雾气最浓的东南海面：“明早退潮，我送你去一趟'),
      mention('ent_loc_2', 'location', '沉钟礁'),
      txt('。”'),
    ]),
  ]);

  const ch2Doc = doc([
    paragraph([
      txt('木船在暗流里颠簸了两日，终于在清晨大退潮时抵近'),
      mention('ent_loc_2', 'location', '沉钟礁'),
      txt('。墨黑色的礁石如巨兽脊骨般刺破海面，空气里弥漫着铁锈与海藻混合的冷冽气息。'),
    ]),
    paragraph([
      mention('ent_char_1', 'character', '沈渡'),
      txt('沿着湿滑的石阶走下浅滩。清澈的海水之下，半截覆满藤壶的青铜巨钟静静斜卧在沙床里，钟壁上的铭文早已被洋流磨平。'),
    ]),
    paragraph([
      txt('就在他俯身辨认裂纹时，一抹冷光刺入眼帘。'),
      fsText(
        '礁石缝隙里卡着半枚银质罗盘，指针却死死指着正北方的雾林，而非磁极。',
        'fs_3',
        'resolved',
      ),
    ]),
    paragraph([
      txt('远处船头的'),
      mention('ent_char_3', 'character', '老陈'),
      txt('忽然敲响铜锣，示意涨潮将至。沈渡将银罗盘收入怀中，抬头望向北方的海岸线——那里云层低垂，隐约可见连绵不绝的'),
      mention('ent_loc_3', 'location', '雾林驿站'),
      txt('方向。'),
    ]),
  ]);

  const ch3Doc = doc([
    paragraph([
      txt('北上三日，松林间的白雾浓得几乎化不开。当木屋檐下的暖黄灯笼浮现时，'),
      mention('ent_char_1', 'character', '沈渡'),
      txt('终于踏入了'),
      mention('ent_loc_3', 'location', '雾林驿站'),
      txt('。'),
    ]),
    paragraph([
      txt('壁炉旁早已坐着一人。'),
      mention('ent_char_2', 'character', '林微'),
      txt('正用干布细细擦拭一本泛黄的皮面册子，听见推门声也未抬头，只淡淡道：“你比星盘推演的晚了半日，听潮人。”'),
    ]),
    paragraph([
      txt('沈渡将那枚银罗盘放在木桌上，指针在靠近皮面册子时剧烈抖动起来。林微终于抬眼，眸色如深秋寒潭：“最后一页被人用灰烬涂抹过，只剩下一个‘汐’字。”'),
    ]),
    paragraph([
      txt('“想要还原那一页，必须去'),
      mention('ent_loc_4', 'location', '苍白高塔'),
      txt('。”她起身披上斗篷，“天亮前翻过山口，否则暴雪会封死山道。”'),
    ]),
  ]);

  const ch4Doc = doc([
    paragraph([
      txt('高原的风如刀锋般掠过石壁。'),
      mention('ent_loc_4', 'location', '苍白高塔'),
      txt('孤零零地刺向铅灰色苍穹，塔身由风化的白岩砌成，每走一步都能听见石阶深处传来的回响。'),
    ]),
    paragraph([
      mention('ent_char_2', 'character', '林微'),
      txt('推开顶层观测室的铁门，漫天星图在穹顶缓缓旋转。室中央是一座巨大的青铜星盘，上面落满细碎的灰烬。'),
    ]),
    paragraph([
      mention('ent_char_1', 'character', '沈渡'),
      txt('走近细看，呼吸微微一滞。'),
      fsText(
        '高塔顶层的星盘裂成两半，缺口恰好与沈渡掌心的铜铃纹路严丝合缝。',
        'fs_4',
        'planted',
      ),
    ]),
    paragraph([
      txt('当铜铃嵌入缺口的刹那，星盘投射出一道微弱的银色光束，越过整片沉寂海峡，直指东南外海的未知深处。“'),
      mention('ent_lore_3', 'lore', '百年大潮周期'),
      txt('就在三日后，”林微轻声道，“那是唯一一次门开的时刻。”'),
    ]),
  ]);

  return {
    book: {
      id: bookId,
      title: '潮汐与灰烬',
      subtitle: '卷一 · 听潮纪事',
      dailyWordGoal: 2000,
      theme: 'paper',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deviceId,
    },
    chapters: [
      {
        id: 'ch_1',
        bookId,
        volumeName: '卷一 · 潮汐与灰烬',
        title: '第一章 灰港无风',
        summary:
          '沈渡重返被海雾封锁的灰港，向老陈打听十年前沉船旧事，铜铃突然在无风夜自鸣。',
        contentJson: ch1Doc,
        wordCount: countTipTapWords(ch1Doc),
        orderIndex: 0,
        primaryPinId: 'pin_1',
        createdAt: now - 30000,
        updatedAt: now - 30000,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ch_2',
        bookId,
        volumeName: '卷一 · 潮汐与灰烬',
        title: '第二章 沉钟之下',
        summary:
          '大退潮露出玄武岩礁群，沈渡在海底青铜巨钟旁拾得异变银罗盘，指向北境雾林。',
        contentJson: ch2Doc,
        wordCount: countTipTapWords(ch2Doc),
        orderIndex: 1,
        primaryPinId: 'pin_2',
        createdAt: now - 20000,
        updatedAt: now - 20000,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ch_3',
        bookId,
        volumeName: '卷一 · 潮汐与灰烬',
        title: '第三章 雾林孤灯',
        summary:
          '沈渡循罗盘北上抵达雾林驿站，与守候多时的星象档案员林微汇合，拼凑灰烬航海志线索。',
        contentJson: ch3Doc,
        wordCount: countTipTapWords(ch3Doc),
        orderIndex: 2,
        primaryPinId: 'pin_3',
        createdAt: now - 10000,
        updatedAt: now - 10000,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ch_4',
        bookId,
        volumeName: '卷一 · 潮汐与灰烬',
        title: '第四章 苍白星盘',
        summary:
          '二人登上苍白高塔，发现破裂的星盘与沈渡铜铃纹路吻合，锁定百年大潮的最终坐标。',
        contentJson: ch4Doc,
        wordCount: countTipTapWords(ch4Doc),
        orderIndex: 3,
        primaryPinId: 'pin_4',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
    ],
    entities: [
      {
        id: 'ent_char_1',
        bookId,
        kind: 'character',
        name: '沈渡',
        aliases: ['听潮人'],
        summary: '主角 · 听潮人',
        detailsMd:
          '左耳佩戴一枚无铭文铜铃，能听见常人无法察觉的潮汐次声波，正在追查十年前灰港失踪案。',
        tags: ['主角', '听潮血脉'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ent_char_2',
        bookId,
        kind: 'character',
        name: '林微',
        aliases: ['档案员'],
        summary: '星象档案员',
        detailsMd:
          '苍白高塔的年轻记录者，随身携带半本被海水浸润过的灰烬航海志，行事冷静克制。',
        tags: ['苍白高塔', '星象学'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ent_char_3',
        bookId,
        kind: 'character',
        name: '老陈',
        aliases: ['老船夫'],
        summary: '灰港摆渡人',
        detailsMd:
          '在灰港守了四十年码头的独眼老船夫，熟悉沉钟礁的每一处暗流，似乎刻意隐瞒着旧事。',
        tags: ['灰港', '归潮号'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ent_char_4',
        bookId,
        kind: 'character',
        name: '阿砚',
        aliases: ['雾林守炉人'],
        summary: '雾林驿站掌灯人',
        detailsMd:
          '常年驻守北境雾林驿站的缄默老者，替来往守秘人传递密信，知道苍白高塔关闭前的旧秘。',
        tags: ['雾林驿站', '守秘人'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ent_loc_1',
        bookId,
        kind: 'location',
        name: '灰港',
        aliases: ['灰海旧港'],
        summary: '咸湿海雾笼罩的旧渔港',
        detailsMd:
          '常年被咸湿海雾笼罩的旧渔港，潮汐钟声曾是船只唯一的归航指引。',
        tags: ['港口', '起点'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ent_loc_2',
        bookId,
        kind: 'location',
        name: '沉钟礁',
        aliases: ['钟礁'],
        summary: '大退潮才显露的玄武岩礁群',
        detailsMd:
          '退潮时才会露出的玄武岩礁群，海底沉睡着三百年前断裂的青铜巨钟。',
        tags: ['海域', '遗迹'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ent_loc_3',
        bookId,
        kind: 'location',
        name: '雾林驿站',
        aliases: ['北境驿站'],
        summary: '北境雾林边缘的孤立木屋',
        detailsMd:
          '北境雾林边缘的孤立木屋驿站，壁炉常年不熄，过客多为守秘人。',
        tags: ['驿站', '雾林'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ent_loc_4',
        bookId,
        kind: 'location',
        name: '苍白高塔',
        aliases: ['星象高塔'],
        summary: '苍白高原风口的天文观测塔',
        detailsMd:
          '矗立在苍白高原风口的天文观测塔，收藏着历代潮汐异常的星象手稿。',
        tags: ['高原', '高塔'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ent_lore_1',
        bookId,
        kind: 'lore',
        name: '听潮术与无铭铜铃',
        aliases: ['听潮术'],
        summary: '秘术法则',
        detailsMd:
          '古老的听潮人血脉能借青铜器物感知海底次声波，但过度聆听会被潮汐记忆反噬。',
        tags: ['秘术法则'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ent_lore_2',
        bookId,
        kind: 'lore',
        name: '归潮号沉船旧案',
        aliases: ['归潮号'],
        summary: '历史禁忌',
        detailsMd:
          '十年前满载星象仪器的“归潮号”在无风夜离奇沉没，幸存者皆闭口不谈。',
        tags: ['历史禁忌'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'ent_lore_3',
        bookId,
        kind: 'lore',
        name: '百年大潮周期',
        aliases: ['百年大潮'],
        summary: '世界观核心',
        detailsMd:
          '每逢百年朔望之交，沉寂海峡会短暂退潮露出深海古门，仅持续一个时辰。',
        tags: ['世界观核心'],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
    ],
    foreshadowings: [
      {
        id: 'fs_1',
        bookId,
        title: '铜铃无风自鸣',
        excerpt:
          '铜铃在无风的夜里轻轻震颤了三下，仿佛回应着海底某处遥远的钟鸣。',
        status: 'hinted',
        plantedChapterId: 'ch_1',
        resolvedChapterId: null,
        linkedEntityIds: ['ent_char_1', 'ent_loc_1', 'ent_lore_1'],
        note: '与海底断裂青铜巨钟和苍白高塔星盘同源共鸣。',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'fs_2',
        bookId,
        title: '老陈左袖焦黑灼痕',
        excerpt:
          '老陈提起十年前那艘“归潮号”时，下意识按住了左袖里一道焦黑的灼痕。',
        status: 'planted',
        plantedChapterId: 'ch_1',
        resolvedChapterId: null,
        linkedEntityIds: ['ent_char_3', 'ent_loc_1', 'ent_lore_2'],
        note: '老陈实为归潮号当年的亲历者。',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'fs_3',
        bookId,
        title: '指向北境雾林的银罗盘',
        excerpt:
          '礁石缝隙里卡着半枚银质罗盘，指针却死死指着正北方的雾林，而非磁极。',
        status: 'resolved',
        plantedChapterId: 'ch_2',
        resolvedChapterId: 'ch_3',
        linkedEntityIds: ['ent_char_1', 'ent_loc_2', 'ent_loc_3'],
        note: '引导沈渡在雾林驿站找到林微与灰烬航海志。',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'fs_4',
        bookId,
        title: '星盘缺口与铜铃纹路',
        excerpt:
          '高塔顶层的星盘裂成两半，缺口恰好与沈渡掌心的铜铃纹路严丝合缝。',
        status: 'planted',
        plantedChapterId: 'ch_4',
        resolvedChapterId: null,
        linkedEntityIds: ['ent_char_1', 'ent_char_2', 'ent_loc_4', 'ent_lore_3'],
        note: '开启百年大潮深海古门的最终钥匙。',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
    ],
    worldMap: {
      id: mapId,
      bookId,
      name: '灰海与北境诸岛',
      bgImagePath: null,
      width: 1200,
      height: 720,
      updatedAt: now,
      deletedAt: null,
      deviceId,
    },
    mapPins: [
      {
        id: 'pin_1',
        mapId,
        entityId: 'ent_loc_1',
        label: '灰港',
        x: 205,
        y: 520,
        pinType: 'city',
        description:
          '常年被咸湿海雾笼罩的旧渔港，潮汐钟声曾是船只唯一的归航指引。',
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'pin_2',
        mapId,
        entityId: 'ent_loc_2',
        label: '沉钟礁',
        x: 432,
        y: 462,
        pinType: 'landmark',
        description:
          '退潮时才会露出的玄武岩礁群，海底沉睡着三百年前断裂的青铜巨钟。',
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'pin_3',
        mapId,
        entityId: 'ent_loc_3',
        label: '雾林驿站',
        x: 528,
        y: 264,
        pinType: 'landmark',
        description:
          '北境雾林边缘的孤立木屋驿站，壁炉常年不熄，过客多为守秘人。',
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'pin_4',
        mapId,
        entityId: 'ent_loc_4',
        label: '苍白高塔',
        x: 838,
        y: 244,
        pinType: 'landmark',
        description:
          '矗立在苍白高原风口的天文观测塔，收藏着历代潮汐异常的星象手稿。',
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
    ],
    mapRoutes: [
      {
        id: 'route_1',
        mapId,
        fromPinId: 'pin_1',
        toPinId: 'pin_2',
        chapterId: 'ch_2',
        travelNote: '乘船 2 日',
        style: 'solid',
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'route_2',
        mapId,
        fromPinId: 'pin_2',
        toPinId: 'pin_3',
        chapterId: 'ch_3',
        travelNote: '北上 3 日',
        style: 'solid',
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
      {
        id: 'route_3',
        mapId,
        fromPinId: 'pin_3',
        toPinId: 'pin_4',
        chapterId: 'ch_4',
        travelNote: '翻越高原 4 日',
        style: 'solid',
        updatedAt: now,
        deletedAt: null,
        deviceId,
      },
    ],
    boardNodes: [
      { id: 'bn_c1', bookId, refType: 'entity', refId: 'ent_char_1', x: 60, y: 100, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_c2', bookId, refType: 'entity', refId: 'ent_char_2', x: 60, y: 310, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_c3', bookId, refType: 'entity', refId: 'ent_char_3', x: 60, y: 520, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_c4', bookId, refType: 'entity', refId: 'ent_char_4', x: 60, y: 720, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_l1', bookId, refType: 'entity', refId: 'ent_lore_1', x: 380, y: 90, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_l2', bookId, refType: 'entity', refId: 'ent_lore_2', x: 380, y: 310, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_l3', bookId, refType: 'entity', refId: 'ent_lore_3', x: 380, y: 530, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_f1', bookId, refType: 'foreshadowing', refId: 'fs_1', x: 700, y: 60, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_f2', bookId, refType: 'foreshadowing', refId: 'fs_2', x: 700, y: 260, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_f3', bookId, refType: 'foreshadowing', refId: 'fs_3', x: 700, y: 460, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_f4', bookId, refType: 'foreshadowing', refId: 'fs_4', x: 700, y: 660, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_loc1', bookId, refType: 'entity', refId: 'ent_loc_1', x: 1030, y: 100, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_loc2', bookId, refType: 'entity', refId: 'ent_loc_2', x: 1030, y: 300, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_loc3', bookId, refType: 'entity', refId: 'ent_loc_3', x: 1030, y: 500, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
      { id: 'bn_loc4', bookId, refType: 'entity', refId: 'ent_loc_4', x: 1030, y: 700, collapsed: false, updatedAt: now, deletedAt: null, deviceId },
    ],
    boardEdges: [
      { id: 'be_1', bookId, sourceNodeId: 'bn_c1', targetNodeId: 'bn_l1', label: '血脉传承', lineStyle: 'solid', updatedAt: now, deletedAt: null, deviceId },
      { id: 'be_2', bookId, sourceNodeId: 'bn_c1', targetNodeId: 'bn_c2', label: '宿命同行', lineStyle: 'solid', updatedAt: now, deletedAt: null, deviceId },
      { id: 'be_3', bookId, sourceNodeId: 'bn_c3', targetNodeId: 'bn_l2', label: '隐瞒真相', lineStyle: 'dashed', updatedAt: now, deletedAt: null, deviceId },
      { id: 'be_4', bookId, sourceNodeId: 'bn_l1', targetNodeId: 'bn_f1', label: '共鸣触发', lineStyle: 'dashed', updatedAt: now, deletedAt: null, deviceId },
      { id: 'be_5', bookId, sourceNodeId: 'bn_l2', targetNodeId: 'bn_f2', label: '关键旧伤', lineStyle: 'dashed', updatedAt: now, deletedAt: null, deviceId },
      { id: 'be_6', bookId, sourceNodeId: 'bn_f1', targetNodeId: 'bn_loc1', label: '发生地', lineStyle: 'solid', updatedAt: now, deletedAt: null, deviceId },
      { id: 'be_7', bookId, sourceNodeId: 'bn_f3', targetNodeId: 'bn_loc2', label: '拾获于', lineStyle: 'solid', updatedAt: now, deletedAt: null, deviceId },
      { id: 'be_8', bookId, sourceNodeId: 'bn_f3', targetNodeId: 'bn_loc3', label: '指针指向', lineStyle: 'dashed', updatedAt: now, deletedAt: null, deviceId },
      { id: 'be_9', bookId, sourceNodeId: 'bn_l3', targetNodeId: 'bn_f4', label: '开启条件', lineStyle: 'dashed', updatedAt: now, deletedAt: null, deviceId },
      { id: 'be_10', bookId, sourceNodeId: 'bn_f4', targetNodeId: 'bn_loc4', label: '藏匿于', lineStyle: 'solid', updatedAt: now, deletedAt: null, deviceId },
      { id: 'be_11', bookId, sourceNodeId: 'bn_c2', targetNodeId: 'bn_loc4', label: '驻守档案', lineStyle: 'solid', updatedAt: now, deletedAt: null, deviceId },
    ],
  };
}
