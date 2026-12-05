# System Uptime

A simple, clean widget for FullWidget that displays how long your computer has been running without a restart.

## Features
- Shows the exact system uptime (Hours : Minutes : Seconds).
- Re-syncs with the Windows system clock every minute to prevent drift.
- Matches the FullWidget theme (colors and fonts adjust automatically).
- Resizes beautifully with the `"grow": 1` setting enabled.

## How it works
The widget uses the `system` permission to read the `uptime` property from `widget.system.info()`. It calculates the exact boot time and updates the display every second based on the actual system clock.

## Installation
You can install this widget directly from the FullWidget Control Center:
1. Open FullWidget Control Center.
2. Go to **Add widgets** → **Online**.
3. Search for "System Uptime" and click **Install**.

Alternatively, you can download the `.fwz` file and double-click it.

## Author
Made by [TheLecxo](https://github.com/TheLecxo).
