import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyPaguyubanStructure, PAGUYUBAN_ROLES } from './structure';

const mocks = vi.hoisted(() => ({
  listEstateRoles: vi.fn(),
  createEstateRole: vi.fn(async () => 'new-id'),
  getRoleLabels: vi.fn(),
  setRoleLabels: vi.fn(async () => undefined),
}));
vi.mock('@/features/rbac/api', () => ({
  listEstateRoles: mocks.listEstateRoles,
  createEstateRole: mocks.createEstateRole,
}));
vi.mock('./api', () => ({
  getRoleLabels: mocks.getRoleLabels,
  setRoleLabels: mocks.setRoleLabels,
}));

describe('applyPaguyubanStructure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listEstateRoles.mockResolvedValue([]);
    mocks.getRoleLabels.mockResolvedValue({ ketua_rw: 'Ketua RW' });
  });

  it('renames the head role and creates the deputy and section roles', async () => {
    const result = await applyPaguyubanStructure();
    expect(mocks.setRoleLabels).toHaveBeenCalledWith({ ketua_rw: 'Ketua Paguyuban' });
    expect(mocks.createEstateRole).toHaveBeenCalledTimes(PAGUYUBAN_ROLES.length);
    expect(mocks.createEstateRole).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Wakil Ketua Paguyuban', baseRoles: ['ketua_rw'] }),
    );
    expect(mocks.createEstateRole).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Wakil Bendahara', baseRoles: ['bendahara'] }),
    );
    expect(mocks.createEstateRole).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Wakil Sekretaris', baseRoles: ['sekretaris'] }),
    );
    expect(mocks.createEstateRole).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Seksi Keamanan', baseRoles: ['koordinator_security'] }),
    );
    expect(result).toEqual({ renamed: true, created: PAGUYUBAN_ROLES.length, skipped: 0 });
  });

  it('can be applied again without duplicating anything', async () => {
    mocks.getRoleLabels.mockResolvedValue({ ketua_rw: 'Ketua Paguyuban' });
    mocks.listEstateRoles.mockResolvedValue(
      PAGUYUBAN_ROLES.map((r, i) => ({ id: `r${i}`, name: r.name.toUpperCase(), baseRoles: r.baseRoles })),
    );
    const result = await applyPaguyubanStructure();
    expect(mocks.setRoleLabels).not.toHaveBeenCalled();
    expect(mocks.createEstateRole).not.toHaveBeenCalled();
    expect(result).toEqual({ renamed: false, created: 0, skipped: PAGUYUBAN_ROLES.length });
  });

  it('creates only the roles that are missing and keeps a name the estate already chose', async () => {
    mocks.getRoleLabels.mockResolvedValue({ ketua_rw: 'Ketua Umum' });
    mocks.listEstateRoles.mockResolvedValue([{ id: 'x', name: 'Wakil Bendahara', baseRoles: ['bendahara'] }]);
    const result = await applyPaguyubanStructure();
    expect(mocks.setRoleLabels).not.toHaveBeenCalled();
    expect(mocks.createEstateRole).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'Wakil Bendahara' }));
    expect(result.created).toBe(PAGUYUBAN_ROLES.length - 1);
    expect(result.skipped).toBe(1);
  });
});
