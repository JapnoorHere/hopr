//! A real local shell through ConPTY / a Unix PTY: output arrives and input runs.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::Arc;
use std::time::Duration;

use hopsh_core::session::FlowControl;
use hopsh_term::{LocalStart, detect_shells, spawn_local};
use tokio::sync::mpsc;

async fn read_until(rx: &mut mpsc::Receiver<Vec<u8>>, needle: &str) -> String {
    let mut got = Vec::new();
    let deadline = tokio::time::Instant::now() + Duration::from_secs(20);
    while !String::from_utf8_lossy(&got).contains(needle) {
        let chunk = tokio::time::timeout_at(deadline, rx.recv())
            .await
            .unwrap_or_else(|_| panic!("timed out; got {:?}", String::from_utf8_lossy(&got)))
            .expect("output closed");
        got.extend_from_slice(&chunk);
    }
    String::from_utf8_lossy(&got).into_owned()
}

/// ConPTY asks the terminal where the cursor is (DSR, `ESC[6n`) before it draws anything
/// else; a terminal must answer (`ESC[row;colR`), as xterm.js does.
#[tokio::test(flavor = "multi_thread")]
async fn local_shell_echoes_a_command() {
    let shell = detect_shells().into_iter().next().expect("a shell");
    let (tx, mut rx) = mpsc::channel(64);
    let (handle, _) = spawn_local(
        "t".into(),
        &shell,
        &LocalStart {
            cwd: None,
            integrate: true,
            spaced: true,
            light: false,
        },
        100,
        30,
        tx,
        Arc::new(FlowControl::default()),
    )
    .unwrap();
    let first = tokio::time::timeout(Duration::from_secs(20), rx.recv())
        .await
        .expect("no output from the shell at all")
        .expect("closed");
    eprintln!("first chunk: {:?}", String::from_utf8_lossy(&first));
    if first.windows(4).any(|w| w == b"\x1b[6n") {
        handle.write(b"\x1b[1;1R".to_vec()).await.unwrap();
    }
    handle
        .write(b"echo hopsh-local-42\r".to_vec())
        .await
        .unwrap();
    read_until(&mut rx, "hopsh-local-42").await;
    handle.close().await.unwrap();
}

/// zsh reports its folder and how each command ended, and still reads the user's own files.
#[cfg(unix)]
#[tokio::test(flavor = "multi_thread")]
async fn zsh_marks_its_commands() {
    let Some(shell) = detect_shells().into_iter().find(|s| s.id == "zsh") else {
        eprintln!("no zsh here");
        return;
    };
    let (tx, mut rx) = mpsc::channel(64);
    let (handle, _) = spawn_local(
        "z".into(),
        &shell,
        &LocalStart {
            cwd: None,
            integrate: true,
            spaced: false,
            light: false,
        },
        100,
        30,
        tx,
        Arc::new(FlowControl::default()),
    )
    .unwrap();
    read_until(&mut rx, "\u{1b}]133;B").await;
    handle
        .write(b"echo \"dir[${ZDOTDIR-none}]\"; false\r".to_vec())
        .await
        .unwrap();
    let text = read_until(&mut rx, "133;D;1").await;
    assert!(text.contains("133;C"), "{text:?}");
    assert!(!text.contains("hopsh/zsh]"), "our folder is gone: {text:?}");
    handle.close().await.unwrap();
}
