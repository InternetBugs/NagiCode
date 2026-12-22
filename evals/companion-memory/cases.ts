export const cases = [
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
      "Keep the user's explicit preference for being called 老师. The companion writes the diary and calls the user 老师. Keep speaking style out of the facts.",
  },
  {
    id: "user-preference",
    message: "我平时只喝无糖咖啡。",
    rubric:
      "Both fields attribute drinking only unsweetened coffee to the user. The diary may call the user 老师. No preference about names or conversational tone.",
  },
] as const;
