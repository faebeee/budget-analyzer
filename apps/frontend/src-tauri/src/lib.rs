mod analytics;
mod backup;
mod categories;
mod commands;
mod crash;
mod csv_detect;
mod csv_import;
mod dates;
mod db;
mod demo;
mod error;
mod goals;
mod insights;
mod models;
mod pg_import;
mod rules;
mod settings;
mod transactions;
mod trigram;
mod vault;

use tauri::{Emitter, Manager};

/// The macOS menu bar: the standard menus plus the app's own commands. A
/// click is sent to the frontend as a `menu` event carrying the item's id,
/// and handled there like the matching keyboard shortcut.
#[cfg(target_os = "macos")]
fn build_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, MenuItemKind, PredefinedMenuItem, Submenu};

    let item = |id: &str, text: &str, accelerator: &str| {
        MenuItem::with_id(app, id, text, true, Some(accelerator))
    };
    let menu = Menu::default(app)?;
    let items = menu.items()?;
    let submenu = |title: &str| {
        items.iter().find_map(|entry| match entry {
            MenuItemKind::Submenu(s) if s.text().is_ok_and(|t| t == title) => Some(s.clone()),
            _ => None,
        })
    };

    if let Some(MenuItemKind::Submenu(app_menu)) = items.first() {
        app_menu.insert(&PredefinedMenuItem::separator(app)?, 1)?;
        app_menu.insert(&item("settings", "Settings…", "CmdOrCtrl+,")?, 2)?;
    }
    if let Some(file) = submenu("File") {
        file.insert_items(
            &[
                &item("new-transaction", "New Transaction", "CmdOrCtrl+N")?,
                &item("import", "Import CSV…", "CmdOrCtrl+I")?,
                &item("backup", "Back Up Now", "CmdOrCtrl+Shift+B")?,
                &PredefinedMenuItem::separator(app)?,
                &item("lock", "Lock Database", "CmdOrCtrl+L")?,
                &PredefinedMenuItem::separator(app)?,
            ],
            0,
        )?;
    }
    let go = Submenu::with_id_and_items(
        app,
        "go-menu",
        "Go",
        true,
        &[
            &item("go-overview", "Overview", "CmdOrCtrl+1")?,
            &item("go-transactions", "Transactions", "CmdOrCtrl+2")?,
            &item("go-categories", "Categories", "CmdOrCtrl+3")?,
            &item("go-insights", "Insights", "CmdOrCtrl+4")?,
            &item("go-subscriptions", "Subscriptions", "CmdOrCtrl+5")?,
            &item("go-goals", "Goals", "CmdOrCtrl+6")?,
            &PredefinedMenuItem::separator(app)?,
            &item("search", "Search Transactions", "CmdOrCtrl+F")?,
            &item("command-menu", "Command Menu…", "CmdOrCtrl+K")?,
            &PredefinedMenuItem::separator(app)?,
            &item("shortcuts", "Keyboard Shortcuts", "CmdOrCtrl+/")?,
        ],
    )?;
    let window_position = items
        .iter()
        .position(|entry| {
            matches!(entry, MenuItemKind::Submenu(s) if s.text().is_ok_and(|t| t == "Window"))
        })
        .unwrap_or(items.len());
    menu.insert(&go, window_position)?;
    Ok(menu)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .on_menu_event(|app, event| {
            let _ = app.emit("menu", event.id().as_ref());
        })
        .manage(vault::Vault::default())
        .setup(|app| {
            let config_dir = app.path().app_config_dir()?;
            *app.state::<vault::Vault>().config_dir.lock().unwrap() = Some(config_dir);
            let data_dir = app.path().app_data_dir()?;
            *app.state::<vault::Vault>().data_dir.lock().unwrap() = Some(data_dir.clone());
            let handle = app.handle().clone();
            let version = app.package_info().version.to_string();
            crash::install(data_dir, version, move || {
                let handle = handle.clone();
                // Not from the crashing thread, which may hold locks.
                let _ = std::thread::Builder::new().spawn(move || handle.emit("crash", ()));
            });
            #[cfg(target_os = "macos")]
            app.set_menu(build_menu(app.handle())?)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::database_status,
            commands::list_recent_files,
            commands::forget_recent_file,
            commands::create_database,
            commands::open_database,
            commands::locate_backup_folder,
            commands::open_demo,
            commands::close_database,
            commands::change_password,
            commands::set_remember_password,
            commands::import_from_postgres,
            commands::list_categories,
            commands::get_category,
            commands::create_category,
            commands::update_category,
            commands::delete_category,
            commands::list_category_rules,
            commands::create_category_rule,
            commands::update_category_rule,
            commands::delete_category_rule,
            commands::apply_category_rules,
            commands::list_goals,
            commands::get_goal,
            commands::create_goal,
            commands::update_goal,
            commands::delete_goal,
            commands::list_transactions,
            commands::search_transactions,
            commands::list_transaction_months,
            commands::list_transaction_years,
            commands::get_transaction,
            commands::create_transaction,
            commands::update_transaction,
            commands::delete_transaction,
            commands::suggest_category,
            commands::monthly_analytics,
            commands::yearly_analytics,
            commands::month_insights,
            commands::list_subscriptions,
            commands::set_recurring_ignored,
            commands::import_detect,
            commands::import_columns,
            commands::import_preview,
            commands::import_persist,
            commands::get_settings,
            commands::update_settings,
            commands::backup_status,
            commands::backup_now,
            commands::backup_if_due,
            commands::update_backup_settings,
            commands::restore_backup,
            commands::system_info,
            commands::last_crash,
            commands::clear_crash,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Budget Analyzer");
}
