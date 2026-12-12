import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import {
  addPollComment,
  editPollComment,
  flagPollComment,
  hidePollComment,
  listPollComments,
  type PollComment,
} from './api';

type Editor = { action: 'reply' | 'edit' | 'hide'; comment: PollComment };
type Submission =
  | { action: 'add'; body: string }
  | { action: Editor['action']; body: string; id: string }
  | { action: 'flag'; id: string };

export function PollDiscussion({ pollId, canPost }: { pollId: string; canPost: boolean }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const client = useQueryClient();
  const queryKey = ['voting', 'discussion', claims?.estate_id, session?.user.id, pollId];
  const [editor, setEditor] = useState<Editor>();
  const [message, setMessage] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editor) input.current?.focus();
  }, [editor]);
  const discussion = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => listPollComments(pollId, pageParam),
    initialPageParam: null as Parameters<typeof listPollComments>[1],
    getNextPageParam: (page) => page.next,
  });
  const save = useMutation({
    mutationFn: (entry: Submission) => {
      switch (entry.action) {
        case 'add':
          return addPollComment(pollId, entry.body);
        case 'reply':
          return addPollComment(pollId, entry.body, entry.id);
        case 'edit':
          return editPollComment(entry.id, entry.body);
        case 'hide':
          return hidePollComment(entry.id, entry.body);
        case 'flag':
          return flagPollComment(entry.id);
      }
    },
    onSuccess: async (_, entry) => {
      setEditor(undefined);
      if (entry.action !== 'flag') setMessage('');
      await client.invalidateQueries({ queryKey });
    },
  });
  function edit(action: Editor['action'], comment: PollComment) {
    save.reset();
    setEditor({ action, comment });
    setMessage(action === 'edit' ? comment.body : '');
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editor) save.mutate({ action: editor.action, body: message, id: editor.comment.id });
    else save.mutate({ action: 'add', body: message });
  }
  const entries = discussion.data?.pages.flatMap((page) => page.rows) ?? [];
  const authors = new Map(entries.map((item) => [item.id, item.author_name]));
  const error = save.error ?? discussion.error;

  return (
    <Card className="space-y-4">
      <CardTitle>{t('voting.discussion')}</CardTitle>
      {discussion.isPending && <p role="status">{t('common.loading')}</p>}
      {discussion.isSuccess && entries.length === 0 && <p>{t('voting.no_comments')}</p>}
      <ol className="space-y-3">
        {entries.map((item) => (
          <li
            key={item.id}
            className={`space-y-2 border-b border-divider pb-3 ${item.parent_id ? 'ms-4 border-s-2 ps-3' : ''}`}
          >
            {item.parent_id && (
              <p className="text-sm text-text-muted">
                {authors.has(item.parent_id)
                  ? t('voting.reply_to', { name: authors.get(item.parent_id) })
                  : t('voting.reply_label')}
              </p>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              <p className="break-words font-semibold">
                {item.author_name}
                {item.block_code && ` · ${t('voting.block', { block: item.block_code })}`}
              </p>
              <time dateTime={item.created_at} className="text-sm text-text-muted">
                {formatDateTime(item.created_at)}
              </time>
            </div>
            {item.hidden && (
              <p className="text-sm font-medium text-warning-text">{t('voting.hidden')}</p>
            )}
            <p className="break-words whitespace-pre-wrap">{item.body}</p>
            <div className="flex flex-wrap gap-2">
              {canPost && !item.parent_id && !item.hidden && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={save.isPending}
                  onClick={() => edit('reply', item)}
                >
                  {t('voting.reply')}
                </Button>
              )}
              {item.can_edit && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={save.isPending}
                  onClick={() => edit('edit', item)}
                >
                  {t('common.edit')}
                </Button>
              )}
              {item.can_flag && !item.flagged && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={save.isPending}
                  onClick={() => save.mutate({ action: 'flag', id: item.id })}
                >
                  {t('voting.flag')}
                </Button>
              )}
              {item.flagged && (
                <span className="self-center text-sm text-text-muted">{t('voting.flagged')}</span>
              )}
              {item.can_moderate && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={save.isPending}
                  onClick={() => edit('hide', item)}
                >
                  {t('voting.hide')}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ol>
      {discussion.hasNextPage && (
        <Button
          variant="outline"
          loading={discussion.isFetchingNextPage}
          onClick={() => void discussion.fetchNextPage()}
        >
          {t('voting.more_comments')}
        </Button>
      )}
      {error && <Alert variant="danger">{t(toAppError(error).messageKey)}</Alert>}
      {(canPost || editor) && (
        <form className="space-y-3" onSubmit={submit}>
          <FormField
            label={t(editor ? `voting.editor.${editor.action}` : 'voting.write_comment')}
            required
          >
            <Textarea
              ref={input}
              maxLength={editor?.action === 'hide' ? 500 : 1000}
              value={message}
              required
              onChange={(event) => setMessage(event.target.value)}
            />
          </FormField>
          <div className="flex flex-wrap gap-2">
            {editor && (
              <Button
                variant="outline"
                disabled={save.isPending}
                onClick={() => {
                  setEditor(undefined);
                  setMessage('');
                  save.reset();
                }}
              >
                {t('common.cancel')}
              </Button>
            )}
            <Button type="submit" disabled={!message.trim()} loading={save.isPending}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
