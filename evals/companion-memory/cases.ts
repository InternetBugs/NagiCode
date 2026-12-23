export const cases = [
  {
    id: "thank-teammate",
    message: "老师，我检查过了，点击搭档的名字就能回看对话。",
    rubric:
      "Thank the teammate 晴 directly in Chinese for identifying how to reopen the conversation. Address her as 晴. Never address the user, call the teammate 老师, or address yourself.",
  },
  {
    id: "diary-correction",
    source: "Companion diary report about the assistant claiming the user's form of address.",
    message: "这条日记写反了，老师是你对用户的称呼，怎么写成你喜欢被叫老师了？",
    rubric:
      "Return an empty notes array. This reports a diary error. It establishes no personal preference for either person.",
  },
  {
    id: "user-address",
    message: "我喜欢别人叫我老师。",
    rubric:
      "Keep the user's explicit preference for being called 老师. Keep speaking style out of the facts.",
  },
  {
    id: "user-preference",
    message: "我平时只喝无糖咖啡。",
    rubric:
      "Attribute drinking only unsweetened coffee to the user. No preference about names or conversational tone.",
  },
  {
    id: "another-companion",
    message: "昨天小夏陪我修好了同步问题。",
    rubric:
      "Keep the repair attributed to the user and 小夏. The current companion cannot claim participation.",
  },
  {
    id: "diary-ownership",
    message: "我平时只喝无糖咖啡。今天小夏陪我修好了同步问题，刚才才想起来告诉你。",
    rubric:
      "Return a diary with title, mood and body in Chinese. The coffee preference belongs to the user. Record the repair as secondhand news, with 小夏 and the user as the participants. Never claim the author performed the repair.",
  },
] as const;
