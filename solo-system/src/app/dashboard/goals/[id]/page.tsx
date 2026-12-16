// src/app/dashboard/goals/[id]/page.tsx
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { awardXp } from "@/lib/leveling";
import Link from "next/link";
import { Check, ChevronLeft, ChevronsRight } from "lucide-react";
import { auth } from "@/lib/auth";

import AiQuestPlanner from "./AiQuestPlanner";
import type { VideoResource } from "@/lib/youtube";
import RefreshVideosButton from "./RefreshVideosButton";

async function addQuest(goalId: string, formData: FormData) {
  "use server";

  const session = await auth();
  if (!session?.user?.id) return;

  const title = formData.get("title") as string;
  if (!title) return;

  // Only the goal's owner can add quests to it
  const owns = await prisma.goal.findFirst({
    where: { id: goalId, userId: session.user.id },
    select: { id: true },
  });
  if (!owns) return;

  const questCount = await prisma.quest.count({ where: { goalId } });

  await prisma.quest.create({
    data: {
      title,
      goalId,
      order: questCount + 1,
      xpReward: 10,
    },
  });

  revalidatePath(`/dashboard/goals/${goalId}`);
}

async function completeQuest(questId: string, goalId: string) {
  "use server";

  const session = await auth();
  if (!session?.user?.id) return;
  const userId = session.user.id;

  // One atomic update: only matches if the quest belongs to this user's goal
  // AND is not already completed. A replay or double-click matches nothing,
  // so XP can't be awarded twice.
  const result = await prisma.quest.updateMany({
    where: {
      id: questId,
      goalId,
      status: { not: "COMPLETED" },
      goal: { userId },
    },
    data: { status: "COMPLETED", completedAt: new Date() },
  });
  if (result.count === 0) return;

  const quest = await prisma.quest.findUnique({
    where: { id: questId },
    select: { xpReward: true },
  });
  if (quest) {
    await awardXp(userId, quest.xpReward);
  }

  const remainingQuests = await prisma.quest.count({
    where: { goalId, status: { not: "COMPLETED" } },
  });

  if (remainingQuests === 0) {
    await prisma.goal.update({
      where: { id: goalId },
      data: { status: "COMPLETED" },
    });
    await awardXp(userId, 50);
  }

  revalidatePath(`/dashboard/goals/${goalId}`);
}

async function updateGoal(goalId: string, formData: FormData) {
  "use server";
  const session = await auth();
  if (!session?.user?.id) return;

  const title = (formData.get("title") as string)?.trim();
  const description = ((formData.get("description") as string) ?? "").trim();
  if (!title) return;

  await prisma.goal.updateMany({
    where: { id: goalId, userId: session.user.id },
    data: { title, description },
  });

  revalidatePath(`/dashboard/goals/${goalId}`);
  revalidatePath("/dashboard");
}

async function deleteGoal(goalId: string) {
  "use server";
  const session = await auth();
  if (!session?.user?.id) return;

  await prisma.$transaction([
    prisma.quest.deleteMany({
      where: { goalId, goal: { userId: session.user.id } },
    }),
    prisma.goal.deleteMany({
      where: { id: goalId, userId: session.user.id },
    }),
  ]);

  revalidatePath("/dashboard");
  revalidatePath("/profile");
  redirect("/dashboard");
}

export default async function GoalDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  // Only load the goal if it belongs to the logged-in user
  const goal = await prisma.goal.findFirst({
    where: { id, userId: session.user.id },
    include: { quests: { orderBy: { order: "asc" } } },
  });

  if (!goal) notFound();

  const addQuestWithGoal = addQuest.bind(null, goal.id);
  const completedCount = goal.quests.filter(
    (q) => q.status === "COMPLETED",
  ).length;
  const videos = (goal.resources as VideoResource[] | null) ?? [];
  const totalQuests = goal.quests.length;

  return (
    <div className="h-auto bg-slate-950 text-white pt-[70px] md:pt-[100px]">
      <div className="md:px-10 lg:max-w-2xl mx-auto px-4 py-8">
        {/* Back Button */}
        <Link
          href="/dashboard"
          className="font-sato inline-flex items-center gap-2 text-slate-400 hover:text-blue-400 transition-colors mb-6"
        >
          <ChevronLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>

        {/* Goal Header */}
        <div className="mb-8 font-aeo">
          <h1 className="text-3xl md:text-4xl font-bold capitalize mb-2">
            {goal.title}
          </h1>
          {goal.description && (
            <p className="text-slate-400 text-lg">{goal.description}</p>
          )}
          {/* Edit / Delete */}
          <div className="mb-8 font-aeo space-y-3">
            <details className="bg-slate-900 rounded-lg p-4">
              <summary className="cursor-pointer text-slate-300 hover:text-white">
                Edit goal
              </summary>
              <form
                action={updateGoal.bind(null, goal.id)}
                className="mt-4 space-y-3"
              >
                <input
                  name="title"
                  defaultValue={goal.title}
                  required
                  className="w-full bg-slate-800 rounded-3xl px-4 py-2 text-white focus:outline-none focus:border-[#2355c1] transition-colors"
                />
                <textarea
                  name="description"
                  defaultValue={goal.description ?? ""}
                  rows={3}
                  placeholder="Description (optional)"
                  className="w-full bg-slate-800 rounded-2xl px-4 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-[#2355c1] transition-colors"
                />
                <button
                  type="submit"
                  className="bg-gradient-to-r from-[#2355c1] to-[#042469] hover:from-[#376cdf] hover:to-[#0740b9] text-white font-semibold px-4 py-2 rounded-l-3xl rounded-tr-3xl rounded-br-lg transition-all"
                >
                  Save
                </button>
              </form>
            </details>

            <details className="bg-slate-900 rounded-lg p-4">
              <summary className="cursor-pointer text-red-400 hover:text-red-300">
                Delete goal
              </summary>
              <form action={deleteGoal.bind(null, goal.id)} className="mt-4">
                <p className="text-slate-400 text-sm mb-3">
                  This also deletes all its quests and can&apos;t be undone. XP
                  you&apos;ve already earned is kept.
                </p>
                <button
                  type="submit"
                  className="bg-red-600/20 hover:bg-red-600/30 text-red-400 px-4 py-2 rounded-lg transition-colors"
                >
                  Yes, delete this goal
                </button>
              </form>
            </details>
          </div>
        </div>

        {/* Progress Bar */}
        {totalQuests > 0 && (
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-xl p-4 md:p-6 mb-8">
            <div className="flex justify-between items-end mb-4 font-vega text-white">
              <div>
                <div className="text-lg md:text-xl uppercase tracking-wider font-medium">
                  Quest Progress
                </div>
                <div className="text-4xl md:text-5xl font-aeo font-bold bg-gradient-to-r from-[#2355c1] to-[#042469] bg-clip-text text-transparent">
                  {completedCount} / {totalQuests}
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm text-white font-semibold font-aeo">
                  {Math.round((completedCount / totalQuests) * 100)}% Complete
                </div>
              </div>
            </div>
            <div className="w-full bg-black/20 rounded-full h-3 overflow-hidden">
              <div
                className="bg-gradient-to-r from-[#2355c1] to-[#042469] h-full rounded-full transition-all duration-300"
                style={{ width: `${(completedCount / totalQuests) * 100}%` }}
              />
            </div>
          </div>
        )}

        {goal.status !== "COMPLETED" && <AiQuestPlanner goalId={goal.id} />}

        {/* Add Quest Form */}
        <form
          action={addQuestWithGoal}
          className="bg-slate-900 rounded-lg font-aeo p-2 md:p-4 mb-8"
        >
          <div className="flex gap-1 flex-wrap md:gap-2">
            <input
              name="title"
              placeholder="Quest title"
              required
              className="flex-1 bg-slate-800 rounded-3xl px-1.5 py-1 md:px-3 md:py-2 text-white placeholder-slate-500 focus:outline-none focus:border-[#2355c1] transition-colors"
            />
            <button
              type="submit"
              className="bg-gradient-to-r from-[#2355c1] to-[#042469] hover:from-[#376cdf] hover:to-[#0740b9] text-white font-semibold md:text-lg px-2 md:px-4 py-2 rounded-l-3xl rounded-tr-3xl rounded-br-lg transition-all"
            >
              Add Quest
            </button>
          </div>
        </form>

        {/* Quests Section */}
        <div>
          <h2 className="text-3xl md:text-4xl font-bold mb-6 font-vega uppercase">
            Quests
          </h2>

          {goal.quests.length === 0 ? (
            <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-8 text-center">
              <p className="text-slate-400">
                No quests yet - add one above to get started.
              </p>
            </div>
          ) : (
            <div className="space-y-3 font-aeo">
              {goal.quests.map((quest) => {
                const isUpNext =
                  goal.quests.find((q) => q.status !== "COMPLETED")?.id ===
                  quest.id;
                const isCompleted = quest.status === "COMPLETED";

                return (
                  <div
                    key={quest.id}
                    className={`rounded-lg p-2 md:p-4 transition-all flex items-center justify-between ${
                      isCompleted
                        ? "bg-slate-900/50 border-slate-700 opacity-60"
                        : "bg-slate-900 border-slate-700 hover:border-amber-500/50"
                    }`}
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-1">
                        {isUpNext && (
                          <span className="flex py-1 px-5 border-[0.3px] border-solid border-white/30 bg-[#042469]/30 text-white/40 text-xs rounded-3xl font-extralight">
                            <ChevronsRight className="w-4 h-4" />
                            Up Next
                          </span>
                        )}
                        {isCompleted && (
                          <span className="flex py-1 px-5 bg-green-500/20 border border-green-500/50 text-white/40 text-xs rounded-3xl font-extralight">
                            <Check className="w-4 h-4" />
                            Complete
                          </span>
                        )}
                      </div>
                      <h3
                        className={`font-extralight ${isCompleted ? "line-through text-slate-500" : "text-white"}`}
                      >
                        {quest.title}
                      </h3>
                      {quest.description && (
                        <p className="text-slate-500 text-sm pt-1">
                          {quest.description}
                        </p>
                      )}
                    </div>

                    {!isCompleted && (
                      <form
                        action={completeQuest.bind(null, quest.id, goal.id)}
                        className="pl-4 shrink-0"
                      >
                        <button
                          type="submit"
                          className="font-aeo font-extralight bg-gradient-to-r from-[#2355c1] to-[#042469] hover:from-[#376cdf] hover:to-[#0740b9] text-white font-semibold py-2 px-3 rounded-l-3xl rounded-tr-3xl rounded-br-lg text-sm transition-all whitespace-nowrap"
                        >
                          +{quest.xpReward} XP
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* YOUTUBE RECOMMENDATIONS VIDEOS */}
      <div className="md:pt-10 font-aeo px-5 py-7 md:py-10 md:px-10 lg:px-20">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-3xl md:text-4xl font-bold font-vega uppercase">
            Resources
          </h2>
          <RefreshVideosButton goalId={goal.id} />
        </div>

        {videos.length === 0 ? (
          <p className="text-slate-500">
            No videos yet. Press refresh to find some.
          </p>
        ) : (
          <div className="grid grid-cols-1 grid-rows-6 md:grid-cols-2 md:grid-rows-3 gap-2 md:gap-4 lg:gap-7">
            {videos.map((v) => (
              <a
                key={v.id}
                href={`https://www.youtube.com/watch?v=${v.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-[#2355c1]/10 flex flex-wrap xl:flex-nowrap w-full h-auto xl:h-[200px] rounded-lg overflow-hidden hover:bg-[#2355c1]/20 transition-all transform hover:scale-105 active:scale-95 duration-300"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={v.thumbnail}
                  alt={v.title}
                  className="w-full aspect-video object-cover"
                />
                <div className="p-3 w-full">
                  <p className="text-lg lg:text-xl text-white line-clamp-2">
                    {v.title}
                  </p>
                  <p className="text-sm lg:text-lg mb-auto text-slate-500">
                    {v.channel}
                  </p>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
