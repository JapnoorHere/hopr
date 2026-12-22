//! The SFTP channel, watched: the protocol library drops its stream when the session ends for
//! any reason and says nothing, so the drop is what marks the session as over.

use std::io;
use std::pin::Pin;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::task::{Context, Poll};

use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};

/// Whether the session still has its stream.
pub(crate) struct Alive(Arc<AtomicBool>);

impl Alive {
    pub(crate) fn get(&self) -> bool {
        self.0.load(Ordering::Relaxed)
    }
}

/// A stream that turns its [`Alive`] off when it is dropped.
pub(crate) struct Watched<S> {
    inner: S,
    alive: Arc<AtomicBool>,
}

impl<S> Watched<S> {
    pub(crate) fn new(inner: S) -> (Self, Alive) {
        let alive = Arc::new(AtomicBool::new(true));
        (
            Self {
                inner,
                alive: alive.clone(),
            },
            Alive(alive),
        )
    }
}

impl<S> Drop for Watched<S> {
    fn drop(&mut self) {
        self.alive.store(false, Ordering::Relaxed);
    }
}

impl<S: AsyncRead + Unpin> AsyncRead for Watched<S> {
    fn poll_read(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        Pin::new(&mut self.inner).poll_read(cx, buf)
    }
}

impl<S: AsyncWrite + Unpin> AsyncWrite for Watched<S> {
    fn poll_write(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<io::Result<usize>> {
        Pin::new(&mut self.inner).poll_write(cx, buf)
    }

    fn poll_flush(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.inner).poll_flush(cx)
    }

    fn poll_shutdown(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.inner).poll_shutdown(cx)
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::Watched;
    use russh_sftp::client::SftpSession;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    #[tokio::test]
    async fn a_reply_too_big_to_read_marks_the_session_as_over() {
        let (client, mut server) = tokio::io::duplex(4096);
        let (watched, alive) = Watched::new(client);
        tokio::spawn(async move {
            let mut hello = [0u8; 9];
            server.read_exact(&mut hello).await.unwrap();
            // Version 3, then a packet that claims 16 MB.
            server
                .write_all(&[0, 0, 0, 5, 2, 0, 0, 0, 3])
                .await
                .unwrap();
            let mut any = [0u8; 64];
            let _ = server.read(&mut any).await;
            server.write_all(&[1, 0, 0, 0, 104]).await.unwrap();
            std::future::pending::<()>().await;
        });
        let session = SftpSession::new(watched).await.unwrap();
        assert!(alive.get());
        assert!(session.canonicalize(".").await.is_err());
        for _ in 0..50 {
            if !alive.get() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        }
        assert!(!alive.get());
    }
}
