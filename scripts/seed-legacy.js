// Seed a legacy-shaped room (old "Pick your kind of night" deck) so the
// boot migration can be verified end-to-end.
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();

async function main() {
  // creator user, name-only like the old build made them
  const u = await p.user.upsert({
    where: { telegramUsername: "johndoe" },
    create: { telegramUsername: "johndoe", displayName: "johndoe" },
    update: {},
  });

  const room = await p.room.create({
    data: {
      code: "LEGACY",
      creatorId: u.id,
      inviteeName: "Astro",
      status: "waiting",
      theme: "sunset",
    },
  });

  const oldDeck = [
    { kind: "vibe", prompt: "Pick your kind of night", options: [{ label: "Warm sunset" }, { label: "Late-night neon" }, { label: "Cozy café corner" }, { label: "Rainy window" }] },
    { kind: "vibe", prompt: "Choose your escape", options: [{ label: "Beach" }, { label: "Mountains" }] },
    { kind: "word", prompt: "Your perfect Sunday, in one word", options: [{ label: "reboot" }, { label: "chaos" }] },
    { kind: "wildcard", prompt: "What song describes your week?", options: [{ label: "an anthem" }, { label: "a lullaby" }], custom: true },
  ];
  let i = 0;
  for (const c of oldDeck) {
    await p.deckCard.create({
      data: { roomId: room.id, index: i++, kind: c.kind, prompt: c.prompt, options: JSON.stringify(c.options), custom: !!c.custom },
    });
  }
  const cards = await p.deckCard.findMany({ where: { roomId: room.id } });
  await p.cardAnswer.create({ data: { roomId: room.id, cardId: cards[0].id, userId: u.id, value: "Warm sunset" } });
  console.log("seeded legacy room", room.code, "cards:", cards.length);
  await p.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
