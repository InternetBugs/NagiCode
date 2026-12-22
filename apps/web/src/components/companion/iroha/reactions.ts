import {
  DEFAULT_COMPANION_PROFILE,
  type CompanionCharacter,
  type CompanionReaction,
} from "@t3tools/contracts";

const reactions = {
  working: [
    "唔……这段代码怎么比万魔殿的公文还绕呀。",
    "本来想看两页书的……算了，先把这里理顺吧。",
    "{address}，这下可好，我的午睡又要缩水了……",
    "哈啊……有点棘手呢。让我再想想。",
  ],
  success: [
    "哼哼，{address}，刚才那一手还不错吧？",
    "收工～看来还来得及睡个午觉呢。",
    "呼……搞定了。稍微夸我两句也可以哦？",
    "怎么样，{address}？偶尔认真一下，还是挺厉害的吧。",
  ],
  failed: ["唔……居然在这里栽了跟头。得仔细看看了。", "好麻烦呀……不过，这可不能就这么算了。"],
  happy: ["嗯哼……{address}，刚刚那句能再说一遍吗？", "再这么夸下去，我可要得意忘形了哦？"],
  idle: [
    "{address}，没别的事的话，我就翻两页书啦。",
    "趁万魔殿还没送来新的公文……",
    "哈啊……就眯五分钟，五分钟就好。",
  ],
} satisfies Record<CompanionReaction, string[]>;

export function presetReactions(profile: CompanionCharacter, mood: CompanionReaction) {
  const preset = DEFAULT_COMPANION_PROFILE;
  if (
    profile.name !== preset.name ||
    profile.personality !== preset.personality ||
    profile.style !== preset.style ||
    profile.background !== preset.background ||
    profile.instructions !== preset.instructions
  )
    return undefined;
  return reactions[mood].join("\n");
}
