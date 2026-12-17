import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyPaguyubanStructure, PAGUYUBAN_ROLES } from './structure';

const mocks = vi.hoisted(() => ({
  listEstateRoles: vi.fn(),
  createEstateRole: vi.fn(async () => 'new-id'),
}));
vi.mock('@/features/rbac/api', () => ({
  listEstateRoles: mocks.listEstateRoles,
  createEstateRole: mocks.createEstateRole,
}));

describe('applyPaguyubanStructure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listEstateRoles.mockResolvedValue([]);
  });

  it('creates the deputy and section roles with the system role each one needs', async () => {
    const result = await applyPaguyubanStructure();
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
    expect(result).toEqual({ created: PAGUYUBAN_ROLES.length, skipped: 0 });
  });

  it('can be applied again without duplicating anything', async () => {
    mocks.listEstateRoles.mockResolvedValue(
      PAGUYUBAN_ROLES.map((r, i) => ({ id: `r${i}`, name: r.name.toUpperCase(), baseRoles: r.baseRoles })),
    );
    const result = await applyPaguyubanStructure();
    expect(mocks.createEstateRole).not.toHaveBeenCalled();
    expect(result).toEqual({ created: 0, skipped: PAGUYUBAN_ROLES.length });
  });

  it('creates only the roles that are missing', async () => {
    mocks.listEstateRoles.mockResolvedValue([{ id: 'x', name: 'Wakil Bendahara', baseRoles: ['bendahara'] }]);
    const result = await applyPaguyubanStructure();
    expect(mocks.createEstateRole).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'Wakil Bendahara' }));
    expect(result).toEqual({ created: PAGUYUBAN_ROLES.length - 1, skipped: 1 });
  });
});
