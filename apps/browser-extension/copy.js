const chinese = chrome.i18n.getUILanguage().startsWith("zh");
export const defaultName = chinese ? "伊吕波" : "Iroha";
export const copy = chinese
  ? {
      offline: "浏览器未连接",
      waiting: "正在等待本机的 NagiCode",
      help: "请在本机 NagiCode 的「设置 → 浏览器」中开启外部浏览器访问，插件会自动重试。",
      paused: "已暂停自动连接",
      disconnect: "断开连接",
      retry: "重新连接",
      takeover: "接管连接",
      busy: "已切换到其他浏览器",
      busyHelp: "点击下方按钮可将连接切换回当前浏览器。",
      more: "更多选项",
      open: "打开标签页",
      workingStatus: "工作中…",
      mine: "你已接管",
      viewer: "正在通过 NagiCode 操作",
      take: "手动接管",
      takeHint: "点击接管控制权",
      browser: "浏览器",
    }
  : {
      offline: "Browser disconnected",
      waiting: "Waiting for NagiCode on this computer",
      help: "Open NagiCode on this computer and turn on external browser access in Settings → Browser. Nagi Browser will retry automatically.",
      paused: "Automatic connection paused",
      disconnect: "Disconnect",
      retry: "Reconnect",
      takeover: "Use this browser",
      busy: "Connected in another browser",
      busyHelp: "Click below to switch the connection back to this browser.",
      more: "More options",
      open: "Open tab",
      workingStatus: "Working…",
      mine: "You have control",
      viewer: "Controlled from NagiCode",
      take: "Take control",
      takeHint: "Click to take control",
      browser: "Browser",
    };

/** Copy naming one companion; everything else is shared with the rest of the extension. */
export const copyFor = (name) =>
  chinese
    ? {
        ...copy,
        name,
        ready: `${name}可以使用这个浏览器`,
        connecting: `正在连接${name}…`,
        connected: `已连接${name}`,
        running: (n) => `${name}正在 ${n} 个标签页中运行`,
        runningMany: (n) => `${n} 个标签页由多个角色运行`,
        working: `${name}工作中…`,
        release: `交还给${name}`,
      }
    : {
        ...copy,
        name,
        ready: `${name} can use this browser`,
        connecting: `Connecting to ${name}…`,
        connected: `Connected to ${name}`,
        running: (n) => `${name} is working in ${n} ${n === 1 ? "tab" : "tabs"}`,
        runningMany: (n) => `${n} ${n === 1 ? "tab" : "tabs"} shared by several companions`,
        working: `${name} is working…`,
        release: `Return to ${name}`,
      };
