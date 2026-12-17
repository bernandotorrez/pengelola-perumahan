import '@/app/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CameraForm } from './CameraForm';

function renderForm(onSave = vi.fn()) {
  render(<CameraForm camera={null} blocks={[]} saving={false} failed={false} onCancel={vi.fn()} onSave={onSave} />);
  return onSave;
}

const name = () => screen.getByLabelText('Nama kamera', { exact: false });
const mode = () => screen.getByLabelText('Cara tayangan langsung');

describe('CameraForm live view', () => {
  it('starts with no live view and shows no address fields', () => {
    renderForm();
    expect(mode()).toHaveValue('');
    expect(screen.queryByLabelText(/Alamat halaman/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Nama siaran')).not.toBeInTheDocument();
  });

  it('saves a camera with no live view as before', async () => {
    const user = userEvent.setup();
    const onSave = renderForm();
    await user.type(name(), 'Pos');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        stream_mode: null, stream_host: null, stream_port: null, stream_path: null, stream_gateway: null, stream_name: null,
      }),
    );
  });

  describe('embed', () => {
    it('shows host, port and path, and the address it will open', async () => {
      const user = userEvent.setup();
      const onSave = renderForm();
      await user.type(name(), 'Bundaran Uji');
      await user.selectOptions(mode(), 'embed');
      expect(screen.queryByLabelText('Nama siaran')).not.toBeInTheDocument();
      await user.type(screen.getByLabelText(/Alamat halaman/), 'cctv.contoh.id');
      await user.type(screen.getByLabelText('Port'), '8443');
      await user.type(screen.getByLabelText(/^Jalur/), '/embed/uji.html');
      expect(screen.getByTestId('stream-preview')).toHaveTextContent('https://cctv.contoh.id:8443/embed/uji.html');
      await user.click(screen.getByRole('button', { name: 'Simpan' }));
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          stream_mode: 'embed', stream_host: 'cctv.contoh.id', stream_port: 8443, stream_path: '/embed/uji.html',
          stream_gateway: null, stream_name: null,
        }),
      );
    });

    it('splits a pasted https address into the three fields on save', async () => {
      const user = userEvent.setup();
      const onSave = renderForm();
      await user.type(name(), 'Bendungan Hilir');
      await user.selectOptions(mode(), 'embed');
      await user.type(screen.getByLabelText(/Alamat halaman/), 'https://cctv.balitower.co.id/Bendungan-Hilir-003-700014_1/embed.html');
      await user.click(screen.getByRole('button', { name: 'Simpan' }));
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          stream_mode: 'embed', stream_host: 'cctv.balitower.co.id', stream_port: null,
          stream_path: '/Bendungan-Hilir-003-700014_1/embed.html',
        }),
      );
    });

    it('refuses plain http and does not save', async () => {
      const user = userEvent.setup();
      const onSave = renderForm();
      await user.type(name(), 'Kamera');
      await user.selectOptions(mode(), 'embed');
      await user.type(screen.getByLabelText(/Alamat halaman/), 'http://192.168.1.10');
      await user.click(screen.getByRole('button', { name: 'Simpan' }));
      expect(await screen.findByText(/Hanya alamat HTTPS/)).toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();
    });

    it('warns that a local network address is out of reach for residents outside it', async () => {
      const user = userEvent.setup();
      renderForm();
      await user.selectOptions(mode(), 'embed');
      await user.type(screen.getByLabelText(/Alamat halaman/), '192.168.1.64');
      expect(screen.getByText(/Alamat jaringan lokal tidak bisa dibuka warga/)).toBeInTheDocument();
    });
  });

  it('keeps a playlist pasted under Embed as an HLS stream, and says so', async () => {
    const user = userEvent.setup();
    const onSave = renderForm();
    await user.type(name(), 'Siaran');
    await user.selectOptions(mode(), 'embed');
    await user.type(screen.getByLabelText(/Alamat halaman/), 'https://pub2.hk-opt.com/LiveApp/streams/8069.m3u8');
    expect(screen.getByText(/akan disimpan dan diputar sebagai HLS langsung/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ stream_mode: 'hls', stream_host: 'pub2.hk-opt.com', stream_path: '/LiveApp/streams/8069.m3u8' }),
    );
  });

  describe('hls', () => {
    it('asks for host, port and a path ending in .m3u8 and shows the stream address', async () => {
      const user = userEvent.setup();
      const onSave = renderForm();
      await user.type(name(), 'Siaran');
      await user.selectOptions(mode(), 'hls');
      expect(screen.queryByLabelText('Nama siaran')).not.toBeInTheDocument();
      await user.type(screen.getByLabelText(/Alamat siaran/), 'pub2.hk-opt.com');
      await user.type(screen.getByLabelText(/^Jalur siaran/), '/LiveApp/streams/8069.m3u8');
      expect(screen.getByTestId('stream-preview')).toHaveTextContent('https://pub2.hk-opt.com/LiveApp/streams/8069.m3u8');
      await user.click(screen.getByRole('button', { name: 'Simpan' }));
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          stream_mode: 'hls', stream_host: 'pub2.hk-opt.com', stream_port: null,
          stream_path: '/LiveApp/streams/8069.m3u8', stream_gateway: null, stream_name: null,
        }),
      );
    });

    it('splits the whole pasted link into host and path', async () => {
      const user = userEvent.setup();
      const onSave = renderForm();
      await user.type(name(), 'Siaran');
      await user.selectOptions(mode(), 'hls');
      await user.type(screen.getByLabelText(/Alamat siaran/), 'https://pub2.hk-opt.com/LiveApp/streams/806970033882204083458834.m3u8');
      await user.click(screen.getByRole('button', { name: 'Simpan' }));
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ stream_mode: 'hls', stream_host: 'pub2.hk-opt.com', stream_path: '/LiveApp/streams/806970033882204083458834.m3u8' }),
      );
    });

    it('refuses a link that is not a playlist or that carries a token', async () => {
      const user = userEvent.setup();
      const onSave = renderForm();
      await user.type(name(), 'Siaran');
      await user.selectOptions(mode(), 'hls');
      await user.type(screen.getByLabelText(/Alamat siaran/), 'https://pub2.hk-opt.com/live/a.m3u8?token=rahasia');
      await user.click(screen.getByRole('button', { name: 'Simpan' }));
      expect(await screen.findByText(/harus berakhir .m3u8 dan tanpa parameter/)).toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();
    });
  });

  describe('gateway', () => {
    it('asks for the gateway kind, address, port and stream name instead of a path', async () => {
      const user = userEvent.setup();
      const onSave = renderForm();
      await user.type(name(), 'Gerbang');
      await user.selectOptions(mode(), 'gateway');
      expect(screen.queryByLabelText(/^Jalur/)).not.toBeInTheDocument();
      await user.selectOptions(screen.getByLabelText('Jenis gateway'), 'mediamtx');
      await user.type(screen.getByLabelText(/Alamat gateway/), 'gw.contoh.id');
      await user.type(screen.getByLabelText('Port'), '8889');
      await user.type(screen.getByLabelText('Nama siaran'), 'gerbang_utama');
      expect(screen.getByTestId('stream-preview')).toHaveTextContent('https://gw.contoh.id:8889/gerbang_utama/');
      await user.click(screen.getByRole('button', { name: 'Simpan' }));
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          stream_mode: 'gateway', stream_host: 'gw.contoh.id', stream_port: 8889, stream_path: null,
          stream_gateway: 'mediamtx', stream_name: 'gerbang_utama',
        }),
      );
    });

    it('needs a stream name', async () => {
      const user = userEvent.setup();
      const onSave = renderForm();
      await user.type(name(), 'Gerbang');
      await user.selectOptions(mode(), 'gateway');
      await user.type(screen.getByLabelText(/Alamat gateway/), 'gw.contoh.id');
      await user.click(screen.getByRole('button', { name: 'Simpan' }));
      expect(await screen.findByText('Isi nama siaran di gateway.')).toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();
    });

    it('drops the other mode\'s fields when the mode changes back to none', async () => {
      const user = userEvent.setup();
      const onSave = renderForm();
      await user.type(name(), 'Pos');
      await user.selectOptions(mode(), 'embed');
      await user.type(screen.getByLabelText(/Alamat halaman/), 'cctv.contoh.id');
      await user.selectOptions(mode(), '');
      await user.click(screen.getByRole('button', { name: 'Simpan' }));
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ stream_mode: null, stream_host: null }));
    });
  });
});
