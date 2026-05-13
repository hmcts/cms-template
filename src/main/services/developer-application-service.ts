import * as ccdClient from "./ccd-client.js";
import { prisma } from "./prisma.js";

export interface ApplicationDraft {
  applicantName?: string;
  applicantEmail?: string;
  githubUsername?: string;
  location?: string;
  yearsExperience?: number;
  primaryLanguage?: string;
  frameworks?: string[];
  motivation?: string;
}

export async function createDraft(submittedById: string | undefined): Promise<{ id: string; caseRef: string | null }> {
  const row = await prisma.developerApplication.create({
    data: { state: "Draft", submittedById }
  });

  let caseRef: string | null = null;
  try {
    const result = await ccdClient.createCase({
      caseTypeId: "CMS",
      jurisdictionId: "DTSSE",
      data: { applicantName: null, applicantEmail: null }
    });
    caseRef = result.caseRef;
    await prisma.developerApplication.update({ where: { id: row.id }, data: { caseRef } });
  } catch (err) {
    console.warn("ccd-client.createCase not yet implemented — application stored in Postgres only", err);
  }

  return { id: row.id, caseRef };
}

export async function updateDraft(applicationId: string, patch: ApplicationDraft): Promise<void> {
  await prisma.developerApplication.update({
    where: { id: applicationId },
    data: patch
  });
}

export async function submit(applicationId: string): Promise<void> {
  const application = await prisma.developerApplication.update({
    where: { id: applicationId },
    data: { state: "Submitted" }
  });

  if (application.caseRef) {
    try {
      await ccdClient.updateCaseShell(application.caseRef, {
        state: "Submitted",
        applicantName: application.applicantName ?? undefined,
        applicantEmail: application.applicantEmail ?? undefined,
        dateSubmitted: new Date().toISOString().slice(0, 10)
      });
    } catch (err) {
      console.warn("ccd-client.updateCaseShell not yet implemented", err);
    }
  }
}

export async function recordDecision(applicationId: string, decision: "Approved" | "Rejected", notes: string): Promise<void> {
  const application = await prisma.developerApplication.update({
    where: { id: applicationId },
    data: { state: decision, reviewerDecision: decision, reviewerNotes: notes }
  });

  if (application.caseRef) {
    try {
      await ccdClient.updateCaseShell(application.caseRef, { state: decision });
    } catch (err) {
      console.warn("ccd-client.updateCaseShell not yet implemented", err);
    }
  }
}

export async function findById(applicationId: string) {
  return prisma.developerApplication.findUnique({ where: { id: applicationId } });
}

export async function findByCaseRef(caseRef: string) {
  return prisma.developerApplication.findUnique({ where: { caseRef } });
}

export async function listForState(state: string) {
  return prisma.developerApplication.findMany({
    where: { state },
    orderBy: { updatedAt: "desc" },
    take: 50
  });
}

export async function listSubmittedBy(submittedById: string) {
  return prisma.developerApplication.findMany({
    where: { submittedById },
    orderBy: { updatedAt: "desc" },
    take: 50
  });
}
