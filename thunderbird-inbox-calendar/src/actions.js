(function (root) {
  "use strict";
  async function perform(api, action, message, folders) {
    switch (action) {
      case "open": {
        try{return await api.messageDisplay.open({messageId:message.id, location:"tab",active:true});}
        catch(error){if(!message.headerMessageId)throw error;return api.messageDisplay.open({headerMessageId:message.headerMessageId,location:"tab",active:true});}
      }
      case "window": return api.messageDisplay.open({messageId:message.id, location:"window"});
      case "reply": return api.compose.beginReply(message.id,"replyToSender");
      case "replyAll": return api.compose.beginReply(message.id,"replyToAll");
      case "forward": return api.compose.beginForward(message.id,"forwardInline");
      case "read": await api.messages.update(message.id,{read:!message.read}); return {read:!message.read};
      case "star": await api.messages.update(message.id,{flagged:!message.flagged}); return {flagged:!message.flagged};
      case "archive": await api.messages.archive([message.id]); return {removed:true};
      case "trash": {
        const trash = folders.find(f => f.accountId === message.accountId && (f.specialUse?.includes("trash") || f.type === "trash"));
        if (!trash) throw new Error("No Trash folder was found for this account.");
        if (trash.id === message.folderId) throw new Error("This message is already in Trash.");
        await api.messages.move([message.id],trash.id);
        return {removed:true};
      }
      default: throw new Error("Unknown mail action.");
    }
  }
  async function bulk(api,action,messages,folders,onSuccess){
    const failures=[];
    for(const m of messages){
      try{
        let change;
        if(["read","unread","star","unstar"].includes(action)){
          change=action==="read"?{read:true}:action==="unread"?{read:false}:action==="star"?{flagged:true}:{flagged:false};
          await api.messages.update(m.id,change);
        }else if(["archive","trash"].includes(action))change=await perform(api,action,m,folders);
        else throw new Error("Unknown bulk action");
        onSuccess(m,change);
      }catch(e){failures.push({id:m.id,error:e.message});}
    }
    return failures;
  }
  root.MailActions = {perform,bulk};
  if (typeof module !== "undefined") module.exports = root.MailActions;
})(globalThis);
