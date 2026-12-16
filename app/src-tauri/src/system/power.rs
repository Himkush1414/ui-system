//! Battery and energy saver. Changes arrive as WM_POWERBROADCAST on the hub
//! (percentage, AC/DC and saver are registered power settings), which emits
//! `power-changed`; views then read `power_state`.

use serde::Serialize;
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PowerState {
    pub has_battery: bool,
    pub percent: Option<u8>,
    pub charging: bool,
    pub plugged_in: bool,
    pub saver: bool,
    pub seconds_left: Option<u32>,
}

#[tauri::command]
pub fn power_state() -> PowerState {
    let mut s = SYSTEM_POWER_STATUS::default();
    if unsafe { GetSystemPowerStatus(&mut s) }.is_err() {
        return PowerState { has_battery: false, percent: None, charging: false, plugged_in: true, saver: false, seconds_left: None };
    }
    let has_battery = s.BatteryFlag != 128 && s.BatteryFlag != 255;
    PowerState {
        has_battery,
        percent: (s.BatteryLifePercent <= 100).then_some(s.BatteryLifePercent),
        charging: s.BatteryFlag & 8 != 0,
        plugged_in: s.ACLineStatus == 1,
        saver: s.SystemStatusFlag == 1,
        seconds_left: (s.BatteryLifeTime != u32::MAX).then_some(s.BatteryLifeTime),
    }
}
