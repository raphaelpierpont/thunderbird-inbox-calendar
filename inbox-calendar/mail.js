(function (root) {
  "use strict";
  class MailSource {
    constructor(api) { this.api=api; this.cache=new Map(); this.colorWarning=""; this.scanWarning=""; }
    clear() { this.cache.clear(); }
    async folders() {
      const accounts=await this.api.accounts.list();let colors=[];this.colorWarning="";
      try { colors=await this.api.accountColors.getAll(); }
      catch (_) { this.colorWarning="Account colors unavailable; using blue. Refresh mail to retry."; }
      const result=[];
      function walk(folders,account) {
        for(const f of folders || []) {
          const configured=colors.find(c=>c.accountId===account.id)?.color;
          const color=/^#[0-9a-f]{6}$/i.test(configured || "")?configured:"#1373d9";
          if(!f.isRoot&&!f.isVirtual&&!f.isUnified)result.push({...f,accountId:account.id,accountName:account.name,accountColor:color,label:`${account.name} / ${(f.path || f.name || "").replace(/^\/+/,"")}`});
          walk(f.subFolders,account);
        }
      }
      for(const account of accounts)walk(account.rootFolder?.subFolders || account.folders,account);
      return result;
    }
    async load(folders,onProgress,cancelled,waitIfPaused=async()=>{}) {
      const indexed=[],rows=[];this.scanWarning="";
      // Read lightweight folder summaries first so account boundaries and page
      // boundaries cannot cause older mail to be scanned before newer mail.
      for(const folder of folders) {
        await waitIfPaused();if(cancelled())return [];
        let page=await this.api.messages.list(folder.id),pendingList=page.id;
        try {
          while(page) {
            await waitIfPaused();if(cancelled())return [];
            for(const message of page.messages)indexed.push({message,folder,orderDate:new Date(message.date).getTime() || 0});
            onProgress(0,undefined,{phase:"indexing",indexed:indexed.length});
            await waitIfPaused();if(cancelled())return [];
            page=page.id?await this.api.messages.continueList(page.id):null;pendingList=page?.id;
          }
        } finally {
          if(pendingList&&this.api.messages.abortList)await this.api.messages.abortList(pendingList).catch(()=>{});
        }
      }
      // The stored Received date is available without fetching MIME content.
      // Read in chunks to keep pause, cancellation and the UI responsive.
      for(let offset=0;offset<indexed.length;offset+=500) {
        await waitIfPaused();if(cancelled())return [];
        const batch=indexed.slice(offset,offset+500);
        try {
          const stamps=await this.api.messageScanOrder.getDates(batch.map(item=>item.message.id));
          const dates=new Map(stamps.map(stamp=>[stamp.messageId,stamp.date]));
          for(const item of batch) {const date=dates.get(item.message.id);if(Number.isFinite(date)&&date>0)item.orderDate=date;}
        } catch (_) {this.scanWarning="Stored received dates unavailable; scanning newest message dates first.";}
      }
      indexed.sort((a,b)=>b.orderDate-a.orderDate || b.message.id-a.message.id);
      let cursor=0,scanned=0;
      onProgress(0,undefined,{phase:"scanning",indexed:indexed.length});
      await Promise.all(Array.from({length:Math.min(4,indexed.length)},async()=>{
        while(cursor<indexed.length&&!cancelled()) {
          await waitIfPaused();if(cancelled()||cursor>=indexed.length)break;
          const {message:m,folder}=indexed[cursor++];let stamp=this.cache.get(m.id),headerFailed=false;
          if(!stamp) {
            try {
              const headers=this.api.messages.getHeaders?await this.api.messages.getHeaders(m.id):(await this.api.messages.getFull(m.id)).headers;
              stamp=CalendarModel.receivedDate(headers,m.date);this.cache.set(m.id,stamp);
            } catch (_) {stamp={date:new Date(m.date),fallback:true};headerFailed=true;}
          }
          if(cancelled())break;
          let row;
          if(Number.isFinite(stamp.date.getTime())) {
            row={...m,...stamp,headerFailed,folderId:folder.id,folderLabel:folder.label,accountId:folder.accountId,accountName:folder.accountName,accountColor:folder.accountColor};rows.push(row);
          }
          onProgress(++scanned,row,{phase:"scanning",indexed:indexed.length});
        }
      }));
      return cancelled()?[]:rows.sort((a,b)=>a.date-b.date);
    }
  }
  root.MailSource=MailSource;
  if(typeof module!=="undefined")module.exports=MailSource;
})(globalThis);
