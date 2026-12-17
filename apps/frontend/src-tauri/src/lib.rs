mod analytics;
mod categories;
mod commands;
mod csv_import;
mod dates;
mod db;
mod error;
mod insights;
mod models;
mod pg_import;
mod settings;
mod transactions;
mod trigram;
mod vault;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(vault::Vault::default())
        .setup(|app| {
            let config_dir = app.path().app_config_dir()?;
            *app.state::<vault::Vault>().config_dir.lock().unwrap() = Some(config_dir);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::database_status,
            commands::list_recent_files,
            commands::forget_recent_file,
            commands::create_database,
            commands::open_database,
            commands::close_database,
            commands::change_password,
            commands::set_remember_password,
            commands::import_from_postgres,
            commands::list_categories,
            commands::get_category,
            commands::create_category,
            commands::update_category,
            commands::delete_category,
            commands::list_transactions,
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
            commands::import_preview,
            commands::import_persist,
            commands::get_settings,
            commands::update_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Budget Analyzer");
}
