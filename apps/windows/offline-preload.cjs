const {contextBridge,ipcRenderer}=require("electron");
contextBridge.exposeInMainWorld("localMedia",{subtitles:()=>ipcRenderer.invoke("dl:subtitles"),read:name=>ipcRenderer.invoke("dl:read",name)});
