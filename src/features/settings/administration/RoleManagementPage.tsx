import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StructureTab } from '@/features/approvals/StructureTab';
import { CustomRolesTab } from '@/features/rbac/CustomRolesTab';
import { DefaultMatrixTab } from '@/features/rbac/DefaultMatrixTab';
import { PageAccessTab } from '@/features/rbac/PageAccessTab';
import { AssignmentsTab } from './AssignmentsTab';

const TABS = ['assignments', 'structure', 'custom', 'access', 'defaults'] as const;
type RoleTab = (typeof TABS)[number];

/** Peran & Akses (super_admin only): staff assignments, paguyuban structure and role names, estate custom roles, menu access, and the defaults. */
export function RoleManagementPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<RoleTab>('assignments');

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('roles.title')}
        subtitle={t('rbac.subtitle')}
        backTo="/admin/pengaturan"
      />
      <Tabs
        value={tab}
        onValueChange={(next) => {
          const match = TABS.find((candidate) => candidate === next);
          if (match) setTab(match);
        }}
      >
        <TabsList aria-label={t('rbac.tabs.label')}>
          {TABS.map((value) => (
            <TabsTrigger key={value} value={value}>
              {t(`rbac.tabs.${value}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="assignments">
          <AssignmentsTab />
        </TabsContent>
        <TabsContent value="structure">
          <StructureTab />
        </TabsContent>
        <TabsContent value="custom">
          <CustomRolesTab />
        </TabsContent>
        <TabsContent value="access">
          <PageAccessTab />
        </TabsContent>
        <TabsContent value="defaults">
          <DefaultMatrixTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
