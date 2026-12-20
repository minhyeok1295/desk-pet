// Draws and saves assets/icon.png (256x256). Run: npm run icon
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const html = `<canvas id="c" width="256" height="256"></canvas><script>
const x=c.getContext('2d');
x.fillStyle='#ffe9c7';x.beginPath();x.roundRect(0,0,256,256,56);x.fill();
x.fillStyle='#b8733a';x.beginPath();x.ellipse(72,120,30,58,-.35,0,7);x.fill();x.beginPath();x.ellipse(184,120,30,58,.35,0,7);x.fill();
x.fillStyle='#e8a15c';x.beginPath();x.arc(128,132,78,0,7);x.fill();
x.fillStyle='#fbe3c2';x.beginPath();x.ellipse(128,170,44,32,0,0,7);x.fill();
x.fillStyle='#2a1a10';x.beginPath();x.arc(98,122,9,0,7);x.arc(158,122,9,0,7);x.fill();x.beginPath();x.ellipse(128,152,14,10,0,0,7);x.fill();
x.fillStyle='#ff6f4f';x.beginPath();x.ellipse(128,190,10,13,0,0,Math.PI);x.fill();
</script>`;

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const url = await w.webContents.executeJavaScript("document.getElementById('c').toDataURL('image/png')");
  const out = path.join(__dirname, '..', 'assets', 'icon.png');
  fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  console.log('Saved:', out);
  app.quit();
});
