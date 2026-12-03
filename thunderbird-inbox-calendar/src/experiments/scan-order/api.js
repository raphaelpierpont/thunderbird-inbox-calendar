var messageScanOrder = class extends ExtensionCommon.ExtensionAPI {
  onShutdown(isAppShutdown) {
    if (!isAppShutdown) Services.obs.notifyObservers(null,"startupcache-invalidate",null);
  }
  getAPI(context) {
    return {messageScanOrder:{getDates:async messageIds => messageIds.map(messageId => {
      let date = 0;
      try {
        const header = context.extension.messageManager.get(messageId);
        if (header) date = (header.getUint32Property("dateReceived") || header.dateInSeconds) * 1000;
      } catch (_) { /* A message may have moved while its folder was indexed. */ }
      return {messageId,date};
    })}};
  }
};
