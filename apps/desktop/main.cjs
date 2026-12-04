const { app, BrowserWindow } = require('electron');
const target = new URL(process.env.DESK_URL || 'http://127.0.0.1:3000');
if(target.protocol !== 'https:' && !(target.protocol === 'http:' && ['127.0.0.1','localhost'].includes(target.hostname))) {
 throw new Error('DESK_URL must be HTTPS or a local loopback URL');
}
if(target.username || target.password) throw new Error('Do not put credentials in DESK_URL');
async function openDesk(){
 const win=new BrowserWindow({width:1280,height:820,title:'Three Acts Desk',backgroundColor:'#121313',webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('will-navigate',(event,url)=>{if(new URL(url).origin!==target.origin)event.preventDefault();});
 await win.loadURL(target.href);
}
app.whenReady().then(openDesk).catch(()=>app.quit());
app.on('window-all-closed',()=>app.quit());
