# Printer installation and setup — Stalkers Social Club

A guide for the bar administrator. It explains how to install the print program
on the bar computer (**Windows, macOS or Ubuntu Linux**) and connect the receipt printers
for kitchen orders, bar orders and bills.

Русская версия: `INSTALL.ru.md`.

Each step has separate instructions for **Windows**, **macOS** and **Ubuntu** —
follow only the ones for your computer.

> The website and the print program are in Russian. In this guide, Russian labels
> are shown in quotes with an English translation, e.g. «Принтеры» (Printers).

---

## How it works

```
Waiter's phone ──► stalkers.co.il website ──► print program ──► printers
   (/orders)          (print queue)            on the bar PC     (bar, kitchen)
```

- A waiter taps «На кухню» (To kitchen), «На бар» (To bar) or «Печать счёта» (Print bill).
  The website puts the receipt in a queue. «Закрыть стол» (Close table) does not print the bill —
  tap «Печать счёта» for that.
- The print program on the bar computer picks up new receipts every 3 seconds
  and prints them on the right printer.
- Which printer prints what (kitchen, bar, bills) is set on the website:
  **/orders → «Принтеры» (Printers) tab**. Changes apply automatically within a few seconds.
- If the program is not running, receipts wait in the queue for 30 minutes and are then dropped.

---

## 0. What you need

| Item | Details |
|---|---|
| Bar computer | Windows 10/11, macOS 12 or newer, or Ubuntu 22.04 / 24.04. Must stay on while the bar is open and be connected to the internet |
| Receipt printers | Any ESC/POS thermal receipt printer (58 or 80 mm paper). Connection: network (LAN/Wi-Fi), USB or Bluetooth |
| The `print-agent` folder | Get it from the website owner (usually as an archive) |
| Token | A secret string; get it from the website owner. **Never forward or publish it** |
| Administrator rights on the computer | Needed to install Node.js and printer drivers. On Ubuntu — the user's password for `sudo` |

> The website owner must set the same token on the server beforehand (`PRINT_AGENT_TOKEN`).
> If in step 5 the program says «PRINT_AGENT_TOKEN не задан на сервере» (token is not set on the server),
> contact the website owner.

### Which printer connection to choose

| | Windows | macOS | Ubuntu |
|---|---|---|---|
| **Network (LAN / Wi-Fi)** | Excellent | Excellent — **recommended** | Excellent — **recommended** |
| **USB** | Good | Works if the Mac shows the printer in Printers & Scanners | Good |
| **Bluetooth** | Works with the manufacturer's driver | Often doesn't work: many Bluetooth printers are not seen by macOS as a printer | Not supported — connect the printer over the network or USB |

A kitchen printer that stands far from the computer is best connected **over the network**.
If the computer is a Mac, connect **all** printers over the network where possible.

---

## 1. Install Node.js

Node.js is the runtime the print program needs.

1. Open https://nodejs.org and download the **LTS** version
   (`.pkg` file for Mac, `.msi` for Windows).
2. Install it with the default options.
3. Check:
   - **Windows:** press `Win+R`, type `cmd`, Enter. In the black window type `node -v`.
   - **macOS:** open Terminal (Finder → Applications → Utilities → Terminal,
     or press `Cmd+Space` and type "Terminal"). Type `node -v`.

   You should see a version such as `v22.12.0` (18 or newer is required).

**Ubuntu** — install from the command line, not from the website. Open Terminal
(`Ctrl+Alt+T`) and run these one by one (the password is not shown while you type — that's normal):

```
sudo apt update
sudo apt install -y curl
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v
```

You should see `v22.…`. Don't install the `npm` package separately — it comes with `nodejs`.

---

## 2. Install the print program

### 2.1. Copy the folder

Copy the `print-agent` folder to a permanent location:

- **Windows:** `C:\Stalkers\print-agent`
- **macOS:** your home folder → `Stalkers/print-agent`
  (in Finder: Go → Home, create a `Stalkers` folder).
  Don't put the program on the Desktop or in Documents or Downloads —
  macOS will keep asking for permission to access those folders.
- **Ubuntu:** your home folder → `Stalkers/print-agent` (path `~/Stalkers/print-agent`).
  You can unpack the archive in Terminal:
  `mkdir -p ~/Stalkers && unzip ~/Downloads/stalkers-print-agent-*.zip -d ~/Stalkers`
  (on a Russian-language Ubuntu the folder is `Загрузки` instead of `Downloads`).
  Don't move the folder after setting up autostart (step 7) — otherwise repeat step 7.

### 2.2. Open a command prompt in that folder

- **Windows:** open the folder in File Explorer, click the address bar at the top,
  type `cmd` and press Enter.
- **macOS:** in Finder right-click the `print-agent` folder →
  Services → New Terminal at Folder.
  If that item is missing: open Terminal, type `cd ` (with a space),
  drag the folder into the Terminal window and press Enter.
- **Ubuntu:** in Files right-click the `print-agent` folder → Open in Terminal.
  Or in Terminal: `cd ~/Stalkers/print-agent`.

### 2.3. Install the program

Run the command below and wait until it finishes (usually under a minute):

```
npm install
```

There must be no errors (`ERR!`). Warnings (`WARN`) can be ignored.

> The program needs no browser: receipts come from the website's server as ready images.

### 2.4. macOS only: allow the start script to run

In the same Terminal window run:

```
chmod +x start-mac.command
xattr -d com.apple.quarantine start-mac.command
```

The first command allows the script to run; the second removes the "downloaded from
the internet" mark. If the second command says `No such xattr`, that's fine — there was no mark.

### 2.5. Ubuntu only: allow the scripts to run

In the same Terminal window run:

```
chmod +x start-linux.sh install-linux-service.sh
```

---

## 3. Settings file `config.json`

1. In the `print-agent` folder, make a copy of `config.example.json` and name it `config.json`.
   - **Windows:** make sure the file is not named `config.json.txt`
     (File Explorer: View → turn on "File name extensions").
   - **macOS:** select the file → `Cmd+D` (duplicate) → rename it to `config.json`.
     If Finder asks about the extension, choose "Use .json".
   - **Ubuntu:** in Terminal, in the program folder: `cp config.example.json config.json`
2. Open `config.json` in a text editor:
   - **Windows:** right-click → Open with → Notepad.
   - **macOS:** right-click → Open With → TextEdit.
     Immediately choose **Format → Make Plain Text**, otherwise TextEdit
     replaces quotes with "smart" quotes and the file becomes unreadable.
   - **Ubuntu:** right-click → Open With Text Editor.
     Or in Terminal: `nano config.json` (save — `Ctrl+O`, Enter; exit — `Ctrl+X`).

3. Fill it in:

   ```json
   {
     "server": "https://stalkers-bar.onrender.com",
     "token": "PASTE-THE-TOKEN-HERE",
     "computer": "Бар"
   }
   ```

   | Field | What to enter |
   |---|---|
   | `server` | The website server address — **exactly `https://stalkers-bar.onrender.com`**, not stalkers.co.il. No trailing `/` |
   | `token` | The token from the website owner, exactly, with no spaces |
   | `computer` | A name for this computer; the website shows it under this name. Latin letters are fine too, e.g. `"Bar"`. If the program also runs on a second computer (e.g. in the kitchen), give it a different name, e.g. `"Kitchen"` |

4. Save. The quotes `"` and commas matter — do not remove them.

---

## 4. Connect the printer to the computer or the network

Choose an option for each printer. Write down the value from the last column — you'll need it in step 6.

| Connection | What to do | Write down |
|---|---|---|
| **Network (LAN / Wi-Fi)** — all systems | see 4.1 | The printer's IP address |
| **USB or Bluetooth — Windows** | see 4.2 | The printer's share name |
| **USB or Bluetooth — macOS** | see 4.3 | The printer's system name |
| **USB — Ubuntu** | see 4.4 | The printer's system name |

### 4.1. Network printer (LAN / Wi-Fi) — Windows, macOS and Ubuntu

1. Connect the printer to the router with a cable (or to Wi-Fi following the printer manual) and turn it on.
   **No driver** is needed on the computer.
2. Find the IP address: on most printers, **turn the printer off, hold the FEED button
   and turn it on** — a self-test page with the IP address prints (e.g. `192.168.1.50`).
3. **Reserve this IP address for the printer** in the router settings
   (DHCP → "Address reservation" / "Static lease").
   Otherwise the address may change after a router restart and printing will stop.
4. The printer and the computer must be on the same network.
5. Check: in the command prompt (Windows) or Terminal (macOS) type
   `ping 192.168.1.50` (your address) — you should get replies. On a Mac and on Ubuntu stop it with `Ctrl+C`.
6. The port is usually **9100** (the standard for receipt printers).

### 4.2. USB or Bluetooth — Windows

1. Install the driver from the printer's disc or the manufacturer's website.
   - Bluetooth: first pair the printer in Settings → Bluetooth & devices,
     then install the driver.
2. Make sure the printer appears in Settings → Bluetooth & devices → Printers & scanners.
3. Turn on sharing:
   Printers & scanners → your printer → Printer properties → Sharing tab →
   tick "Share this printer" → enter a **share name without spaces or non-Latin letters**,
   e.g. `POS80BAR` → OK.
4. Write down this share name.

> If receipts do not print, or print as garbage with the manufacturer's driver,
> switch the printer to the **"Generic / Text Only"** driver (Generic → Generic / Text Only)
> and repeat step 3.

### 4.3. USB or Bluetooth — macOS

1. Connect the printer with a USB cable and turn it on.
   - Bluetooth: first pair the printer in System Settings → Bluetooth.
2. System Settings → Printers & Scanners → "Add Printer, Scanner or Fax…" →
   select the printer in the list.
   In "Use" choose **Generic PostScript Printer** — no manufacturer driver is needed,
   the print program sends the data directly. Click Add.
3. Find the printer's system name: in Terminal type

   ```
   lpstat -p
   ```

   You'll see a line like `printer POS80_bar is idle` — the name here is `POS80_bar`.
4. Write down this name.

> If the printer is not in the list in step 2, macOS doesn't see it as a printer
> (common for Bluetooth and some USB receipt printers). In that case connect it
> **over the network** (4.1) or use a Windows computer.

### 4.4. USB — Ubuntu

No manufacturer driver is needed: the print program sends the data directly.

1. Connect the printer with a USB cable and turn it on.
2. In Terminal install the printing system (a regular Ubuntu already has it — the command does no harm):

   ```
   sudo apt install -y cups
   ```

3. Find the printer's address:

   ```
   sudo lpinfo -v | grep usb
   ```

   You'll see a line like `direct usb://POS/80?serial=0123456789`.
   You need the address **after** the word `direct` — in the example `usb://POS/80?serial=0123456789`.
4. Add the printer (the name in **Latin letters, no spaces**, e.g. `POS80_bar`;
   put your own address instead of the example, **in single quotes**):

   ```
   sudo lpadmin -p POS80_bar -E -v 'usb://POS/80?serial=0123456789' -m raw
   ```

   The warning `Raw queues are deprecated` is normal — the printer has been added.
5. Check: `lpstat -p` should show `printer POS80_bar is idle`.
6. Write down the name (`POS80_bar`).

> Ubuntu sometimes adds a USB printer by itself under another name and with its own driver.
> Don't use that one — on the website enter the name you created in step 4.
>
> If step 3 shows no `usb://` line, check the cable and power, reconnect the printer
> and try again. Connect Bluetooth printers on Ubuntu **over the network** (4.1).

---

## 5. Start the print program

### Windows

Double-click `start-windows.bat` in the `print-agent` folder.

### macOS

Double-click `start-mac.command` in the `print-agent` folder. Terminal opens.

- If macOS says it can't open the file from an unidentified developer:
  **right-click the file → Open → Open** (needed only once).
  Or: System Settings → Privacy & Security → at the bottom, "Open Anyway".
- If it says `Permission denied`, repeat step 2.4.
- **Network printers, macOS 15 and newer:** on the first print macOS may ask whether
  Terminal may "find devices on your local network". Click **Allow**.
  If no prompt appeared and the printer is "unreachable" although `ping` works, enable it manually:
  System Settings → Privacy & Security → Local Network → turn on Terminal.

### Ubuntu

For the first check run the program in Terminal, in the `print-agent` folder:

```
./start-linux.sh
```

Once everything works (step 6), stop it (`Ctrl+C`) and turn on autostart (step 7) —
then you don't need to keep a Terminal window open.

### What a correct start looks like

A window with messages opens:

```
12:00:01 Программа печати 2.1.0 — чеки приходят с сервера готовыми, браузер не нужен
12:00:01 Сервер: https://stalkers-bar.onrender.com
12:00:01 Компьютер: «Бар». Принтеры настраиваются на сайте: /orders/printers
12:00:01 Жду заданий… (Ctrl+C — выход)
12:00:01 Для компьютера «Бар» нет принтеров. Добавьте их на сайте: /orders/printers
```

(Server: …; Computer: "Бар", printers are set up on the website; Waiting for jobs…;
No printers for computer "Бар", add them on the website.)

The last line is normal on the first start — printers are added in the next step.
**Do not close the window** — the program runs while it is open (you may minimise it).

If you see an error, see "Troubleshooting".

---

## 6. Add the printers on the website

This step is the same for all systems.

1. On a phone or computer open **https://stalkers.co.il/orders** → **«Принтеры» (Printers)** tab.
2. The «Компьютеры с программой печати» (Computers running the print program) box must show
   **«Бар — на связи»** (Бар — online) in green.
   If it's missing, the program has not connected — see "Troubleshooting".
3. Tap **«Добавить принтер» (Add printer)** and fill in:

   | Field | What to choose |
   |---|---|
   | «Название» (Name) | Any name, e.g. «Бар» (Bar) or «Кухня» (Kitchen) |
   | «Компьютер с программой печати» (Computer) | The `computer` name from `config.json` (e.g. «Бар») |
   | «Что печатает» (What it prints) | **«Кухня»** — kitchen orders, **«Бар»** — bar orders, **«Счета»** — guest bills. You can select several |
   | «Подключение» (Connection) | Network — «Сетевой принтер (IP-адрес)»; USB/Bluetooth on Windows — «USB / Bluetooth — Windows»; USB/Bluetooth on Mac and USB on Ubuntu — «USB / Bluetooth — Mac / Linux» |
   | IP address and port / share name / system name | The value written down in step 4 |
   | 58 мм / 80 мм | Printer paper width |
   | «Отрезать ленту» (Cut paper) | Turn on if the printer has an auto-cutter |
   | «Включён» (Enabled) | Leave on |

4. Tap «Сохранить» (Save). Within 5–10 seconds the printer shows **«На связи» (Online)**.
5. Tap **«Пробная печать» (Test print)**. A receipt with the logo and lines in English,
   Hebrew and Russian should print. Below the button you'll see
   «Пробный чек напечатан» (Test receipt printed) or an error message.
6. Check the summary at the top of the page: each line **Кухня / Бар / Счета**
   (Kitchen / Bar / Bills) must show a printer. A red line «никто не печатает» (nobody prints)
   means those receipts won't be printed.

Typical setup: printer «Бар» prints **Bar + Bills**, printer «Кухня» prints **Kitchen**.

---

## 7. Keep printing working every day

### Windows

1. **Autostart:** press `Win+R`, type `shell:startup`, Enter. Drag `start-windows.bat` into the folder
   that opens **with the right mouse button** → "Create shortcuts here".
2. **Turn off sleep:** Settings → System → Power → "Put my device to sleep after" → **Never**.
3. **Updates:** a restart after updates stops printing until someone signs in.
   Check the computer before the bar opens, or set up automatic sign-in to Windows.

### macOS

1. **Autostart:** System Settings → General → Login Items →
   under "Open at Login" click "+" → choose `start-mac.command`.
2. **Automatic login** (so the program starts after a restart without you):
   System Settings → Users & Groups → "Automatically log in as" → choose the user.
   If the option is unavailable, FileVault encryption is on — then someone must
   sign in manually after each restart.
3. **Sleep:** while the program runs, `start-mac.command` itself keeps the Mac awake.
   In addition:
   - **Laptop (MacBook):** keep it **plugged into power with the lid open** —
     with the lid closed the Mac sleeps. System Settings → Battery → Options →
     turn on "Prevent automatic sleeping on power adapter when the display is off".
   - **Mac mini / iMac:** System Settings → Energy Saver →
     turn on "Prevent automatic sleeping when the display is off".
4. **macOS updates:** System Settings → General → Software Update →
   Automatic Updates — turn off "Install macOS updates" so the Mac doesn't restart
   by itself while the bar is open. Update manually on a day off.

### Ubuntu

1. **Autostart:** if the program is running from `./start-linux.sh`, stop it (`Ctrl+C`).
   Then in Terminal, in the `print-agent` folder, run (without `sudo` — the script asks for the password itself):

   ```
   ./install-linux-service.sh
   ```

   The script prints «Готово…» (Done) and shows the program's first messages, as in step 5.
   The program now runs in the background: you can close Terminal. It starts by itself
   when the computer is turned on — **no login needed** — and restarts if it stops.
2. **The program's messages** (instead of a window): `journalctl -u stalkers-print -f`
   (exit with `Ctrl+C`; the program keeps running).
3. **Turn off sleep:** Settings → Power → Automatic Suspend → **off**.
   More reliable — one command (sleep is turned off completely, also when a laptop lid is closed):

   ```
   sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
   ```

4. **Updates:** Ubuntu doesn't restart by itself. After a restart printing starts automatically.

---

## 8. Daily operation

- The `/orders` page header has an indicator:
  - **green «Принтеры на связи»** (Printers online) — all good;
  - **red** — the program is not responding or some receipts failed to print.
    Tap it: a list opens with «Повторить» (Retry) and «Убрать» (Dismiss) buttons.
- To reprint an order — the printer button on the order card on the «Кухня»/«Бар» (Kitchen/Bar) screen.
- **Kitchen printer broken?** /orders → «Принтеры» → on the bar printer's card tap
  «Кухня» (Kitchen). Kitchen orders immediately start printing at the bar. Nothing needs restarting.
- **Replaced a printer?** Tap «Изменить» (Edit, the pencil) on its card, enter the new IP or name,
  save and tap «Пробная печать» (Test print).
- **To stop the program:** close its window (on a Mac, the Terminal window — confirm "Terminate").
  Ubuntu: `sudo systemctl stop stalkers-print`; start it again with `sudo systemctl start stalkers-print`.

### Updating the print program

When the website owner sends a new version (an archive with the `print-agent` folder):

1. Close the print program window.
2. Put your `config.json` from the old `print-agent` folder aside.
3. Delete the old `print-agent` folder and unpack the new one in its place.
4. Put `config.json` back into the new folder.
5. Open the command line in the folder (step 2.2) and run `npm install`.
6. Start the program (step 5). The first line in its window shows the new version number.
7. On the website, in «Принтеры» (Printers), press «Пробная печать» (Test print) on every printer.

**Ubuntu:** in step 1 run `sudo systemctl stop stalkers-print` instead of closing the window;
in step 6 run `./install-linux-service.sh` (the version number is in the messages it shows).

---

## 9. Troubleshooting

Look at the messages in the print program window and on the printer card on the website.

### Common (all systems)

| Message or symptom | Cause and what to do |
|---|---|
| `Нет файла настроек …config.json` (no settings file) | There is no `config.json` in the `print-agent` folder, or it has another name (`config.json.txt`, `config copy.json`). See step 3 |
| `Unexpected token … in JSON` | A mistake in `config.json`: a missing quote or comma, or smart quotes. Compare with the sample in step 3 |
| `token — вставьте настоящий токен от владельца сайта` (paste the real token) | `config.json` still has the sample `ВСТАВЬТЕ-ТОКЕН…`, or the token contains Russian letters or spaces. Paste the token from the website owner |
| `Не удалось получить настройки принтеров: Неверный токен` (could not get printer settings: wrong token) | The token in `config.json` doesn't match the server. Check for extra spaces |
| `… PRINT_AGENT_TOKEN не задан на сервере` (token not set on the server) | Contact the website owner — the token is not configured on the server |
| `Не удалось получить настройки принтеров: fetch failed` / `Нет связи с сервером` (no connection to the server) | No internet on the computer, or a wrong `server` address. Check that the website opens in a browser. When the connection returns, the program continues by itself |
| `Для компьютера «…» нет принтеров` (no printers for this computer) | There are no printers for this computer on the website, or they are disabled. The printer's «Компьютер» (Computer) field must match `computer` in `config.json` exactly |
| Website shows «Программа печати пока не подключалась» (the print program hasn't connected yet) | The program is not running or can't reach the website. Check the messages in its window |
| `Принтер 192.168.… недоступен — выключен или не в сети` (printer unreachable — off or not on the network) | The printer is off, out of paper, unplugged, or its IP changed. Check `ping`, print a self-test and compare the IP (step 4.1). On a Mac, also see "Local Network" below |
| `Could not find Chrome` | This is the old print program (1.x), which needed Chrome. Install the new version from the website owner's archive (replace the whole `print-agent` folder, keep `config.json`) and run `npm install`. On start the new version shows «Программа печати 2.1.0» (or newer) |
| `Сервер не прислал картинку чека — обновите сервер сайта` (the server sent no receipt image — update the website server) | The print program is newer than the website server. Contact the website owner |
| Garbage characters or blank paper | The printer doesn't support ESC/POS, or the driver alters the data. Windows: "Generic / Text Only" driver (step 4.2). macOS: Generic PostScript Printer (step 4.3) |
| Receipt too narrow or cut off on the right | Wrong paper width. Change 58/80 mm in the printer settings on the website |
| Paper is not cut | No auto-cutter, or «Отрезать ленту» (Cut paper) is off in the printer settings |
| Receipts come out on the wrong printer | Check the «Кухня / Бар / Счета» buttons on the printer cards. If two printers share a role, each receipt prints once but on either of them — keep each role on one printer |
| Indicator is red but printers work | Old unprinted receipts are still in the list. Open the indicator and tap «Убрать» (Dismiss) |

### Windows only

| Message or symptom | Cause and what to do |
|---|---|
| `'node' is not recognized as an internal or external command` | Node.js is not installed, or the computer was not restarted after installing. Repeat step 1 and restart the computer |
| An error like "The network name cannot be found" | Wrong share name, or sharing is off. See step 4.2 |
| The program doesn't start after a restart | Check the shortcut in the `shell:startup` folder (step 7) |

### macOS only

| Message or symptom | Cause and what to do |
|---|---|
| `command not found: node` | Node.js is not installed. Repeat step 1, then close and reopen Terminal |
| "start-mac.command can't be opened because it is from an unidentified developer" | Right-click the file → Open → Open. Or run the commands from step 2.4 |
| `Permission denied` when starting `start-mac.command` | Do step 2.4 (`chmod +x start-mac.command`) |
| Network printer "unreachable" (`EHOSTUNREACH` or `ENETUNREACH`) although `ping` works | macOS blocks Terminal from the local network. System Settings → Privacy & Security → Local Network → turn on Terminal, then close and restart `start-mac.command` |
| `lp: The printer or class does not exist` | Wrong printer name. Check with `lpstat -p` (step 4.3) and fix it on the website |
| The printer is not in Printers & Scanners | macOS doesn't see this USB/Bluetooth printer. Connect it over the network (step 4.1) |
| Printing stops at night or when the lid is closed | The Mac went to sleep. See step 7 (sleep, lid, power) |
| macOS asks for access to Documents / Desktop | The program is in one of those folders. Move it to your home folder (step 2.1) or click Allow |

### Ubuntu only

| Message or symptom | Cause and what to do |
|---|---|
| `Command 'node' not found` / `node: command not found` | Node.js is not installed. Repeat step 1 |
| `Permission denied` when running `./start-linux.sh` or `./install-linux-service.sh` | Do step 2.5 (`chmod +x …`) |
| `spawn lp ENOENT` | The printing system is not installed. `sudo apt install -y cups` (step 4.4) |
| `lp: The printer or class does not exist` | Wrong printer name. Check with `lpstat -p` (step 4.4) and fix it on the website |
| `lpstat -p` says `printer POS80_bar disabled` | The printer was off during printing and the system paused it. Turn the printer on and run `sudo cupsenable POS80_bar` (your name) |
| The computer is "offline" on the website although it is on | Check the messages: `journalctl -u stalkers-print -n 50`. If they show a mistake in `config.json`, fix the file and run `sudo systemctl restart stalkers-print` |
| The program doesn't start after the folder was moved | The service runs the program from the old place. In the new folder run `./install-linux-service.sh` |
| Printing stops when nobody is using the computer | The computer goes to sleep. See step 7, item 3 |

To remove autostart: `./install-linux-service.sh --remove`.

If the problem persists, send the website owner a screenshot of the print program window
(on Ubuntu — the output of `journalctl -u stalkers-print -n 50`)
and a screenshot of the «Принтеры» (Printers) tab.

---

## Quick checklist

- [ ] Node.js installed (`node -v` shows a version)
- [ ] `print-agent` folder copied, `npm install` done
- [ ] macOS: step 2.4 done (start script allowed to run); Ubuntu — step 2.5
- [ ] `config.json` created with `server`, `token`, `computer`
- [ ] Printers connected; IP reserved in the router / sharing on (Windows) / printer added to the system (macOS, Ubuntu)
- [ ] Program running, the computer is online on the website
- [ ] macOS with network printers: Terminal allowed "Local Network"
- [ ] Printers added on the website, test print succeeded
- [ ] Kitchen, Bar and Bills assigned to printers (no red lines)
- [ ] Autostart on, sleep off; on a Mac — automatic login, laptop on power with the lid open; on Ubuntu — `./install-linux-service.sh` done
