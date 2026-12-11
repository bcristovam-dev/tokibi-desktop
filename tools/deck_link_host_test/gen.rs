#![allow(dead_code)]
mod esp32_rgb565 {
    pub const ESP32_SCREEN_WIDTH: u16 = 480;
    pub const ESP32_SCREEN_HEIGHT: u16 = 320;
    pub const ESP32_WIRE_MAGIC: &[u8; 4] = b"TKB1";
    pub fn crc32_ieee(bytes: &[u8]) -> u32 {
        let mut crc: u32 = 0xFFFF_FFFF;
        for &b in bytes { crc ^= u32::from(b); for _ in 0..8 { let mask = (crc & 1).wrapping_neg(); crc = (crc >> 1) ^ (0xEDB8_8320 & mask); } }
        !crc
    }
}
#[path = "../../crates/tokibi-core/src/agent_approval.rs"]
mod agent_approval;
#[path = "../../crates/tokibi-core/src/agent_deck.rs"]
mod agent_deck;
use agent_approval::*;
use std::fs;
fn frame(kind: u8, payload: &[u8]) -> Vec<u8> {
    // mesmo layout do build_esp32_wire_packet (tipo 3), reproduzido aqui só para o teste
    let crc = esp32_rgb565::crc32_ieee(payload);
    let mut out = b"TKB1".to_vec();
    out.push(kind);
    out.extend_from_slice(&480u16.to_le_bytes());
    out.extend_from_slice(&320u16.to_le_bytes());
    out.push(0); out.push(0);
    out.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    out.extend_from_slice(&crc.to_le_bytes());
    out.extend_from_slice(payload);
    out
}
fn main() {
    let v7 = PendingView { id: 7, provider: "claude".into(), project: "tokibi".into(), tool: "Bash".into(), summary: "idf.py -p COM5 flash \"x\" cafe\u{e9}".into(), expires_in_sec: 85 };
    let v9 = PendingView { id: 9, provider: "claude".into(), project: "site".into(), tool: "Edit".into(), summary: "a.ts".into(), expires_in_sec: 85 };
    fs::write("/tmp/tokibi_deck_link/req9.bin", encode_permission_request(&v9, 3)).unwrap();
    let v8 = PendingView { id: 8, provider: "codex".into(), project: "api".into(), tool: "Write".into(), summary: "src/main.rs".into(), expires_in_sec: 85 };
    fs::write("/tmp/tokibi_deck_link/req7.bin", encode_permission_request(&v7, 1)).unwrap();
    fs::write("/tmp/tokibi_deck_link/req8.bin", encode_permission_request(&v8, 2)).unwrap();
    fs::write("/tmp/tokibi_deck_link/clear7.bin", encode_permission_clear(7, "answered")).unwrap();
    fs::write("/tmp/tokibi_deck_link/clear8pc.bin", encode_permission_clear(8, "resolved_pc")).unwrap();
    fs::write("/tmp/tokibi_deck_link/clear9.bin", encode_permission_clear(9, "timeout")).unwrap();
    let state = br#"{"clock":"09:41","pageName":"Principal","cpuPercent":12,"memoryUsedPercent":40,"widgets":[{"label":"CPU","value":"12%"}]}"#;
    fs::write("/tmp/tokibi_deck_link/state.bin", frame(3, state)).unwrap();
    // quadro de agentes (pacote 0x06): um espera permissão, outro trabalha, um terminou
    let board = agent_deck::DeckBoard::new();
    board.on_event("claude", "s1", "tokibi-desktop", "permissionrequest", 100);
    board.on_event("codex", "s2", "api caf\u{e9}", "userpromptsubmit", 100);
    board.on_event("claude", "s3", "docs", "stop", 100);
    fs::write("/tmp/tokibi_deck_link/agents.bin", board.encode_packet(160)).unwrap();
    // lê o que o firmware respondeu
    if let Ok(tx) = fs::read("/tmp/tokibi_deck_link/tx.bin") {
        let mut r = DeckAnswerReader::new();
        let mut noisy = b"I (99) tokibi_hub: ok\r\n".to_vec();
        noisy.extend_from_slice(&tx);
        let got = r.feed(&noisy);
        println!("RUST LEU: {:?}", got);
        assert_eq!(got.len(), 2);
        assert_eq!(got[0], DeckAnswer { id: 7, decision: ApprovalDecision::Allow });
        assert_eq!(got[1], DeckAnswer { id: 8, decision: ApprovalDecision::Deny });
        println!("RUST OK");
    }
}
