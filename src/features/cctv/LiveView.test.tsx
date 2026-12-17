import '@/app/i18n';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LiveViewDialog, PLAYER_MESSAGE } from './LiveView';

const hlsCamera = {
  name: 'Siaran HLS', stream_mode: 'hls', stream_host: 'pub2.hk-opt.com', stream_port: null,
  stream_path: '/LiveApp/streams/8069.m3u8', stream_gateway: null, stream_name: null,
};
const embedCamera = { ...hlsCamera, name: 'Embed', stream_mode: 'embed', stream_path: '/embed.html' };

function fromPlayer(frame: HTMLIFrameElement, status: string, type = PLAYER_MESSAGE, detail?: string) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: { type, status, detail }, source: frame.contentWindow }));
  });
}

describe('LiveViewDialog status (admin check)', () => {
  it('says whether an HLS stream really plays, from what the player reports', async () => {
    const user = userEvent.setup();
    render(<LiveViewDialog camera={hlsCamera} label="Uji tayangan" showStatus />);
    await user.click(screen.getByRole('button', { name: 'Uji tayangan Siaran HLS' }));
    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('Tayangan langsung Siaran HLS') as HTMLIFrameElement;
    expect(within(dialog).getByRole('status')).toHaveTextContent('Memuat siaran');
    fromPlayer(frame, 'playing');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Berhasil: siaran tayang.');
    fromPlayer(frame, 'error');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Gagal: siaran tidak bisa diputar');
  });

  it('shows the short failure code the player sends, so a failure on a phone can be described', async () => {
    const user = userEvent.setup();
    render(<LiveViewDialog camera={hlsCamera} label="Uji tayangan" showStatus />);
    await user.click(screen.getByRole('button', { name: 'Uji tayangan Siaran HLS' }));
    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('Tayangan langsung Siaran HLS') as HTMLIFrameElement;
    fromPlayer(frame, 'error', PLAYER_MESSAGE, 'manifestLoadError');
    expect(within(dialog).getByRole('status')).toHaveTextContent('(manifestLoadError)');
    fromPlayer(frame, 'error', PLAYER_MESSAGE, '<script>alert(1)</script>');
    expect(within(dialog).getByRole('status')).not.toHaveTextContent('script');
  });

  it('ignores messages that do not come from its own frame or are not the player\'s', async () => {
    const user = userEvent.setup();
    render(<LiveViewDialog camera={hlsCamera} label="Uji tayangan" showStatus />);
    await user.click(screen.getByRole('button', { name: 'Uji tayangan Siaran HLS' }));
    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('Tayangan langsung Siaran HLS') as HTMLIFrameElement;
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { type: PLAYER_MESSAGE, status: 'playing' }, source: window }));
    });
    fromPlayer(frame, 'playing', 'lain');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Memuat siaran');
  });

  it('for another kind of page can only say that it loaded', async () => {
    const user = userEvent.setup();
    render(<LiveViewDialog camera={embedCamera} label="Uji tayangan" showStatus />);
    await user.click(screen.getByRole('button', { name: 'Uji tayangan Embed' }));
    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('Tayangan langsung Embed');
    act(() => { frame.dispatchEvent(new Event('load')); });
    expect(within(dialog).getByRole('status')).toHaveTextContent('Halaman termuat.');
  });

  it('shows no status line unless asked to (residents)', async () => {
    const user = userEvent.setup();
    render(<LiveViewDialog camera={embedCamera} label="Perbesar" />);
    await user.click(screen.getByRole('button', { name: 'Perbesar Embed' }));
    expect(within(await screen.findByRole('dialog')).queryByRole('status')).not.toBeInTheDocument();
  });

  it('renders nothing for a camera without a live address', () => {
    const { container } = render(
      <LiveViewDialog camera={{ ...hlsCamera, stream_mode: null, stream_host: null, stream_path: null }} label="Uji tayangan" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
