const {contextBridge,ipcRenderer}=require("electron");
contextBridge.exposeInMainWorld("localMedia",{read:name=>ipcRenderer.invoke("dl:read",name)});
