import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '../test/user';
import type { PersonOnKiosk } from '../spotify/auth';
import PhonePicker from './PhonePicker';

const anna = (phoneAddress: string): PersonOnKiosk => ({
  spotifyId: 'anna',
  name: 'Anna',
  imageUrl: '',
  phoneAddress,
  active: true,
  signedIn: true
});

const links = vi.hoisted(() => ({ setPersonPhone: vi.fn() }));
const monitor = vi.hoisted(() => ({ readBluetoothReport: vi.fn(), pairPhone: vi.fn() }));
vi.mock('../utils/phoneLinks', () => links);
vi.mock('../utils/bluetoothMonitor', () => monitor);

describe('PhonePicker', () => {
  beforeEach(() => {
    links.setPersonPhone.mockReset();
    monitor.readBluetoothReport.mockResolvedValue({
      phones: [
        { address: 'AA:01', name: 'Anna’s iPhone', isHere: false },
        { address: 'AA:02', name: 'Olav’s iPhone', isHere: true }
      ]
    });
  });

  it('names the linked phone, and links the one picked', async () => {
    const onChange = vi.fn();
    render(<PhonePicker person={anna('aa:01')} name="Anna" onChange={onChange} />);
    const button = screen.getByRole('button', { name: 'Anna’s phone' });
    expect(await screen.findByText('Anna’s iPhone')).toBeInTheDocument();
    await userEvent.click(button);
    expect(screen.getByRole('button', { name: 'Anna’s iPhone' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Olav’s iPhone' }));
    expect(links.setPersonPhone).toHaveBeenCalledWith('anna', 'AA:02');
    expect(onChange).toHaveBeenCalled();
  });

  it('names a phone the Pi no longer lists by its address, and one without a name by its address', async () => {
    monitor.readBluetoothReport.mockResolvedValue({ phones: [{ address: 'AA:03', name: '', isHere: false }] });
    const { rerender } = render(<PhonePicker person={anna('AA:09')} name="Anna" onChange={vi.fn()} />);
    expect(await screen.findByText('AA:09')).toBeInTheDocument();
    rerender(<PhonePicker person={anna('AA:03')} name="Anna" onChange={vi.fn()} />);
    expect(screen.getByText('AA:03')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Anna’s phone' }));
    expect(screen.getByRole('button', { name: 'AA:03' })).toBeInTheDocument();
  });

  it('says No phone when none is linked, and lists nothing when the Pi cannot say', async () => {
    monitor.readBluetoothReport.mockRejectedValue(new Error('no Pi'));
    render(<PhonePicker person={anna('')} name="Anna" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Anna’s phone' }));
    expect(screen.getAllByRole('button', { name: 'No phone' })).toHaveLength(1);
  });

  it("pairs a new phone for the person in the setup's wizard, and reads the saved phones again afterwards", async () => {
    monitor.pairPhone.mockResolvedValue(undefined);
    const onChange = vi.fn();
    render(<PhonePicker person={anna('')} name="Anna" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Anna’s phone' }));
    await userEvent.click(screen.getByRole('button', { name: 'Pair new phone' }));
    const wizard = screen.getByRole('dialog', { name: 'Pair Anna’s phone' });
    expect(within(wizard).getByRole('navigation', { name: 'Pair Anna’s phone' })).toHaveTextContent('Presence');
    await userEvent.click(within(wizard).getByRole('button', { name: 'OK' }));
    expect(monitor.pairPhone).toHaveBeenCalledWith(true);
    const reads = monitor.readBluetoothReport.mock.calls.length;
    await userEvent.click(within(wizard).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Pair Anna’s phone' })).not.toBeInTheDocument();
    expect(onChange).toHaveBeenCalled();
    expect(monitor.readBluetoothReport.mock.calls.length).toBeGreaterThan(reads);
  });

  it('unlinks with No phone', async () => {
    render(<PhonePicker person={anna('AA:01')} name="Anna" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Anna’s phone' }));
    await userEvent.click(screen.getByRole('button', { name: 'No phone' }));
    expect(links.setPersonPhone).toHaveBeenCalledWith('anna', '');
  });
});
