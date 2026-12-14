import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../index';
import { contests, participants, userTrust, users, votes } from '../schema';
import { wrapDbError } from './helpers';

export async function listParticipantsByContestDb(
  contestId: string,
  status: 'pending' | 'approved' | 'rejected' | 'eliminated' | 'waitlisted' | 'all' = 'approved'
) {
  try {
    const whereClause =
      status === 'all'
        ? eq(participants.contestId, contestId)
        : and(eq(participants.contestId, contestId), eq(participants.status, status));

    const rows = await db
      .select({
        participant: participants,
        author: {
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
        },
      })
      .from(participants)
      .leftJoin(users, eq(participants.userUid, users.firebaseUid))
      .where(whereClause)
      .orderBy(desc(participants.submittedAt));

    return rows.map(({ participant, author }) => ({
      id: participant.id,
      contest_id: participant.contestId,
      user_id: participant.userUid,
      submission_data: participant.submissionData,
      status: participant.status,
      admin_note: participant.adminNote,
      submitted_at: participant.submittedAt.toISOString(),
      profiles: author
        ? {
            username: author.username,
            display_name: author.displayName,
            avatar_url: author.avatarUrl,
          }
        : undefined,
    }));
  } catch (error) {
    wrapDbError('listParticipantsByContestDb', error);
  }
}

export async function getParticipantByIdDb(id: string) {
  try {
    const rows = await db
      .select({
        participant: participants,
        author: {
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
        },
      })
      .from(participants)
      .leftJoin(users, eq(participants.userUid, users.firebaseUid))
      .where(eq(participants.id, id))
      .limit(1);

    const hit = rows[0];
    if (!hit) return null;

    return {
      id: hit.participant.id,
      contest_id: hit.participant.contestId,
      user_id: hit.participant.userUid,
      submission_data: hit.participant.submissionData,
      status: hit.participant.status,
      admin_note: hit.participant.adminNote,
      submitted_at: hit.participant.submittedAt.toISOString(),
      profiles: hit.author
        ? {
            username: hit.author.username,
            display_name: hit.author.displayName,
            avatar_url: hit.author.avatarUrl,
          }
        : undefined,
    };
  } catch (error) {
    wrapDbError('getParticipantByIdDb', error);
  }
}

export async function listParticipantsByUserDb(uid: string) {
  try {
    const rows = await db
      .select({
        participant: participants,
        contest: {
          id: contests.id,
          title: contests.title,
          status: contests.status,
          type: contests.type,
        },
      })
      .from(participants)
      .leftJoin(contests, eq(participants.contestId, contests.id))
      .where(eq(participants.userUid, uid))
      .orderBy(desc(participants.submittedAt));

    return rows.map(({ participant, contest }) => ({
      id: participant.id,
      contest_id: participant.contestId,
      user_id: participant.userUid,
      submission_data: participant.submissionData,
      status: participant.status,
      admin_note: participant.adminNote,
      submitted_at: participant.submittedAt.toISOString(),
      contests: contest || undefined,
    }));
  } catch (error) {
    wrapDbError('listParticipantsByUserDb', error);
  }
}

export async function listPendingParticipantsDb(includeWaitlisted = false) {
  try {
    const whereClause = includeWaitlisted
      ? inArray(participants.status, ['pending', 'waitlisted'])
      : eq(participants.status, 'pending');

    const rows = await db
      .select({
        participant: participants,
        author: {
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
        },
        trust: {
          score: userTrust.score,
          level: userTrust.level,
        },
        contest: {
          id: contests.id,
          title: contests.title,
          status: contests.status,
          type: contests.type,
          maxParticipants: contests.maxParticipants,
        },
      })
      .from(participants)
      .leftJoin(users, eq(participants.userUid, users.firebaseUid))
      .leftJoin(userTrust, eq(participants.userUid, userTrust.userUid))
      .leftJoin(contests, eq(participants.contestId, contests.id))
      .where(whereClause)
      .orderBy(desc(participants.submittedAt));

    return rows.map(({ participant, author, trust, contest }) => ({
      id: participant.id,
      contest_id: participant.contestId,
      user_id: participant.userUid,
      submission_data: participant.submissionData,
      status: participant.status,
      admin_note: participant.adminNote,
      submitted_at: participant.submittedAt.toISOString(),
      profiles: author
        ? {
            username: author.username,
            display_name: author.displayName,
            avatar_url: author.avatarUrl,
            trust_score: trust ? Number(trust.score) : 1.0,
            trust_level: trust?.level ?? 'new',
          }
        : undefined,
      contests: contest
        ? {
            id: contest.id,
            title: contest.title,
            status: contest.status,
            type: contest.type,
            max_participants: contest.maxParticipants,
          }
        : undefined,
    }));
  } catch (error) {
    wrapDbError('listPendingParticipantsDb', error);
  }
}

export async function createParticipantDb(params: {
  contestId: string;
  userUid: string;
  submissionData: Record<string, unknown>;
  status?: 'pending' | 'approved' | 'waitlisted';
  adminNote?: string | null;
  allowMultiple?: boolean;
}) {
  try {
    if (!params.allowMultiple) {
      const existing = await db
        .select({ id: participants.id })
        .from(participants)
        .where(
          and(
            eq(participants.contestId, params.contestId),
            eq(participants.userUid, params.userUid)
          )
        )
        .limit(1);
      if (existing.length > 0) {
        return { duplicate: true as const, participant: null };
      }
    }

    const id = `part_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const inserted = await db
      .insert(participants)
      .values({
        id,
        contestId: params.contestId,
        userUid: params.userUid,
        submissionData: params.submissionData,
        status: params.status || 'approved',
        adminNote: params.adminNote ?? null,
        submittedAt: new Date(),
      })
      .returning();

    const row = inserted[0];
    return {
      duplicate: false as const,
      participant: {
        id: row.id,
        contest_id: row.contestId,
        user_id: row.userUid,
        submission_data: row.submissionData,
        status: row.status,
        admin_note: row.adminNote,
        submitted_at: row.submittedAt.toISOString(),
      },
    };
  } catch (error) {
    wrapDbError('createParticipantDb', error);
  }
}

export async function updateParticipantDb(
  id: string,
  updates: {
    status?: 'pending' | 'approved' | 'rejected' | 'eliminated' | 'waitlisted';
    adminNote?: string | null;
    submissionData?: Record<string, unknown>;
  }
) {
  try {
    const patch: Partial<typeof participants.$inferInsert> = {};
    if (updates.status) patch.status = updates.status;
    if (updates.adminNote !== undefined) patch.adminNote = updates.adminNote;
    if (updates.submissionData) patch.submissionData = updates.submissionData;

    const updated = await db
      .update(participants)
      .set(patch)
      .where(eq(participants.id, id))
      .returning();

    return updated[0] || null;
  } catch (error) {
    wrapDbError('updateParticipantDb', error);
  }
}

export async function deleteParticipantDb(id: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(participants)
      .where(eq(participants.id, id))
      .returning({ id: participants.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteParticipantDb', error);
  }
}

export async function resetParticipantVotesDb(participantId: string): Promise<void> {
  try {
    await db.delete(votes).where(eq(votes.participantId, participantId));
  } catch (error) {
    wrapDbError('resetParticipantVotesDb', error);
  }
}
