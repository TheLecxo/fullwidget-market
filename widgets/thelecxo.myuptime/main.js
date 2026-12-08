const uptimeEl = document.getElementById('uptime-value');

const LABEL = {
  "zh-TW": "系統已運行",
  "zh-CN": "系统已运行",
  "en": "System online for"
};
document.getElementById("label-text").textContent = LABEL[widget.locale] || LABEL.en;

let bootTime = 0;

function formatUptime(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const timeStr = String(hours).padStart(2, '0') + ':' +
                  String(minutes).padStart(2, '0') + ':' +
                  String(seconds).padStart(2, '0');
                  
  // If it has been running for more than a day, show days
  return days > 0 ? `${days}d ${timeStr}` : timeStr;
}

function updateUptime() {
  if (bootTime === 0) return;
  const currentUptime = Date.now() - bootTime;
  uptimeEl.textContent = formatUptime(currentUptime);
}

async function syncWithSystem() {
  try {
    const pc = await widget.system.info();
    bootTime = Date.now() - pc.uptime; 
    updateUptime();
  } catch (error) {
    console.error("Sync failed:", error);
    uptimeEl.textContent = "Error";
  }
}

async function initUptime() {
  await syncWithSystem();

  setInterval(updateUptime, 1000);

  setInterval(syncWithSystem, 60000);
}

initUptime();