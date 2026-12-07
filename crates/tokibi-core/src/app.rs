use tokibi_contracts::ShellStatusV1;

/// Describes the current foundation phase without exposing host-specific data.
pub fn shell_status() -> ShellStatusV1 {
    ShellStatusV1 {
        contract: "tokibi.shell.status",
        schema_version: 1,
        app_name: "Tokibi",
        phase: "foundation",
    }
}

