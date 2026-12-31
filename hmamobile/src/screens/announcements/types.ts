export type AnnouncementAttachment = {
  id: number;
  name: string;
  mimetype?: string;
  url?: string;
};

export type HRAnnouncement = {
  id: number;
  title: string;
  body: string;
  revision?: number;
  publish_at?: string | false;
  expires_at?: string | false;
  requires_ack?: boolean;
  acknowledged_at?: string | false;
  priority?: string | number | false | null;
  priority_label?: string;
  level?: string | number | false | null;
  attachments?: AnnouncementAttachment[];
};
