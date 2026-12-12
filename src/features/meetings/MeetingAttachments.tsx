import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/ui/file-upload';
import { useAuth } from '@/features/auth/useAuth';
import type { EventRow } from '@/features/events/api';
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_TYPES,
  downloadMeetingAttachment,
  listMeetingAttachments,
  uploadMeetingAttachment,
} from './api';

export function MeetingAttachments({
  event,
  editable = false,
}: {
  event: EventRow;
  editable?: boolean;
}) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const client = useQueryClient();
  const [files, setFiles] = useState<File[]>([]);
  const key = [
    'meeting-attachments',
    event.estate_id,
    event.id,
    session?.user.id,
    claims?.claims_version,
    claims?.aal,
  ];
  const attachments = useQuery({
    queryKey: key,
    queryFn: () => listMeetingAttachments(event.estate_id, event.id),
  });
  const upload = useMutation({
    mutationFn: (file: File) => uploadMeetingAttachment(event, file),
    onSuccess: async () => {
      setFiles([]);
      await client.invalidateQueries({ queryKey: key });
    },
  });
  const download = useMutation({ mutationFn: downloadMeetingAttachment });

  if (!editable && attachments.isSuccess && attachments.data.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{t('meetings.attachments')}</h2>
      {attachments.isPending && <p role="status">{t('common.loading')}</p>}
      {attachments.isError && <Alert variant="danger" title={t('meetings.load_error')} />}
      {attachments.data && attachments.data.length > 0 && (
        <ul className="space-y-2">
          {attachments.data.map((file) => (
            <li key={file.id}>
              <Button
                variant="outline"
                className="max-w-full whitespace-normal text-left"
                onClick={() => download.mutate(file)}
                disabled={download.isPending}
              >
                <span className="wrap-anywhere">{file.label}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <>
          <FileUpload
            accept={ATTACHMENT_TYPES}
            maxBytes={ATTACHMENT_MAX_BYTES}
            maxFiles={1}
            value={files}
            onChange={setFiles}
          />
          <Button
            variant="outline"
            loading={upload.isPending}
            loadingText={t('common.loading')}
            disabled={!files[0]}
            onClick={() => {
              if (files[0]) upload.mutate(files[0]);
            }}
          >
            {t('meetings.upload_attachment')}
          </Button>
        </>
      )}
      {(upload.isError || download.isError) && (
        <Alert variant="danger" title={t('meetings.attachment_error')} />
      )}
    </section>
  );
}
