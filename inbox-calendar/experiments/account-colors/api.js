/* Read-only access to the color Thunderbird assigns to each account root. */
var accountColors = class extends ExtensionCommon.ExtensionAPI {
  onShutdown(isAppShutdown) {
    if (!isAppShutdown) Services.obs.notifyObservers(null,"startupcache-invalidate",null);
  }
  getAPI() {
    return {accountColors: {getAll: async () => {
      const {MailServices} = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
      const {FolderTreeProperties} = ChromeUtils.importESModule("resource:///modules/FolderTreeProperties.sys.mjs");
      return Array.from(MailServices.accounts.accounts, account => ({
        accountId: account.key,
        color: FolderTreeProperties.getColor(account.incomingServer.rootFolder.URI) || "#1373d9"
      }));
    }}};
  }
};
