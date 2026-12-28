import { execFileSync, spawn } from 'node:child_process';

/*
 * `npx convex dev` and the dev server reachable from phones, in this one terminal, with Tavrn opened
 * as the app installed in Chrome from localhost:5173, whose id follows from that address. One already
 * open is left alone, as its page reloads itself once the dev server is back. Convex's own `--start`
 * opens a second console window on Windows. Ctrl+C reaches both, since they share this console.
 */

const env = { ...process.env, BROWSER: 'chrome', BROWSER_ARGS: '--profile-directory=Default --app-id=ndjofhiachanoojclgdaoneclphigkeh' };

/** Whether a window of the app is open. One of Chrome itself ends its title in its own name. */
function isOpen(): boolean
{
    const script = `
        Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
        $chrome = (Get-Process chrome -ErrorAction SilentlyContinue).Id
        $windows = [Windows.Automation.AutomationElement]::RootElement.FindAll('Children', [Windows.Automation.Condition]::TrueCondition).Current
        @($windows | Where-Object { $_.ProcessId -in $chrome -and $_.Name -match 'Tavrn' -and $_.Name -notmatch 'Google Chrome$' }).Count -gt 0`;

    return execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim() === 'True';
}

for (const command of ['convex dev', `vite --host${isOpen() ? '' : ' --open /tavrn'}`])
    spawn(command, { shell: true, stdio: 'inherit', env });
