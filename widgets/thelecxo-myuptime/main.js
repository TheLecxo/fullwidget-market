const uptimeEl = document.getElementById('uptime-value');
let bootTime = 0;

// Format milliseconds to HH:MM:SS
function formatUptime(ms) {
  // Prevent negative numbers if system reports slightly ahead
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return String(hours).padStart(2, '0') + ':' +
         String(minutes).padStart(2, '0') + ':' +
         String(seconds).padStart(2, '0');
}

// Update the display
function updateUptime() {
  if (bootTime === 0) return;
  const currentUptime = Date.now() - bootTime;
  uptimeEl.textContent = formatUptime(currentUptime);
}

// Re-sync with Windows to fix any drift
async function syncWithSystem() {
  try {
    const pc = await widget.system.info();
    // Subtract 500ms to align perfectly with Windows' internal rounding
    bootTime = Date.now() - pc.uptime - 500; 
    updateUptime();
  } catch (error) {
    console.error("Sync failed:", error);
    uptimeEl.textContent = "Error";
  }
}

async function initUptime() {
  await syncWithSystem();

  // Update every second for the visual timer
  setInterval(updateUptime, 1000);

  // Re-sync with the system every 60 seconds to prevent any drift
  setInterval(syncWithSystem, 60000);
}

initUptime();