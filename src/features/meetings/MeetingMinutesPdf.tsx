import { Document, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import type { EventRow } from '@/features/events/api';
import { getTextItems, type MeetingAction, type MeetingAttendee, type Minutes } from './api';

const styles = StyleSheet.create({
  page: { fontFamily: 'Helvetica', fontSize: 11, padding: 40, lineHeight: 1.45, color: '#23332a' },
  title: { fontFamily: 'Helvetica-Bold', fontSize: 20, marginBottom: 8 },
  section: { fontFamily: 'Helvetica-Bold', fontSize: 13, marginTop: 16, marginBottom: 4 },
  row: { marginBottom: 3 },
});

export function renderMeetingMinutes(input: {
  event: EventRow;
  minutes: Minutes;
  actions: MeetingAction[];
  attendees: MeetingAttendee[];
  assignees: ReadonlyMap<string, string>;
  timezone: string;
  labels: {
    title: string;
    summary: string;
    decisions: string;
    actions: string;
    attendance: string;
    none: string;
  };
}) {
  const { event, minutes, actions, attendees, assignees, timezone, labels } = input;
  const stamp = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: timezone,
  });
  const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'UTC' });
  const decisions = getTextItems(minutes.decisions, 'text');
  const present = attendees.filter((entry) => entry.attended);
  return pdf(
    <Document title={labels.title}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{labels.title}</Text>
        <Text>{stamp.format(new Date(event.start_at))}</Text>
        {event.location && <Text>{event.location}</Text>}
        <Text style={styles.section}>{labels.summary}</Text>
        <Text>{minutes.summary_md}</Text>
        <Text style={styles.section}>{labels.decisions}</Text>
        <View>
          {decisions.length ? (
            decisions.map((item, index) => (
              <Text key={index} style={styles.row}>
                {index + 1}. {item}
              </Text>
            ))
          ) : (
            <Text>{labels.none}</Text>
          )}
        </View>
        <Text style={styles.section}>{labels.actions}</Text>
        <View>
          {actions.length ? (
            actions.map((item) => (
              <Text key={item.id} style={styles.row}>
                {item.title} · {assignees.get(item.assignee_id ?? '') ?? labels.none} ·{' '}
                {item.due_date ? date.format(new Date(item.due_date + 'T00:00:00Z')) : labels.none}
              </Text>
            ))
          ) : (
            <Text>{labels.none}</Text>
          )}
        </View>
        <Text style={styles.section}>{labels.attendance}</Text>
        <View>
          {present.length ? (
            present.map((entry) => (
              <Text key={entry.user_id} style={styles.row}>
                {entry.full_name}
              </Text>
            ))
          ) : (
            <Text>{labels.none}</Text>
          )}
        </View>
      </Page>
    </Document>,
  ).toBlob();
}
