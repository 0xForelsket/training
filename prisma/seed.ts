import { InstructionVersionStatus, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export async function seedDatabase(): Promise<{
  operatorId: string;
  supervisorId: string;
  outsiderId: string;
  instructionId: string;
}> {
  await prisma.userScope.deleteMany();
  await prisma.auditEvent.deleteMany();
  await prisma.eSignature.deleteMany();
  await prisma.issue.deleteMany();
  await prisma.instructionVersion.deleteMany();
  await prisma.workInstruction.deleteMany();
  await prisma.assetCode.deleteMany();
  await prisma.machine.deleteMany();
  await prisma.user.deleteMany();

  const operator = await prisma.user.create({
    data: {
      email: "operator1@factory.local",
      displayName: "Operator One",
      role: "operator",
      authSecret: "1234"
    }
  });

  const supervisor = await prisma.user.create({
    data: {
      email: "supervisor1@factory.local",
      displayName: "Supervisor One",
      role: "supervisor",
      authSecret: "9999"
    }
  });

  const outsider = await prisma.user.create({
    data: {
      email: "operator2@factory.local",
      displayName: "Operator Two",
      role: "operator",
      authSecret: "2222"
    }
  });

  await prisma.userScope.createMany({
    data: [
      {
        userId: operator.id,
        scopeType: "line",
        scopeValue: "Line A"
      },
      {
        userId: supervisor.id,
        scopeType: "line",
        scopeValue: "Line A"
      },
      {
        userId: outsider.id,
        scopeType: "line",
        scopeValue: "Line B"
      }
    ]
  });

  const machine = await prisma.machine.create({
    data: {
      id: "M-100",
      name: "Filler 1",
      line: "Line A",
      workstation: "WS-10"
    }
  });

  await prisma.assetCode.create({
    data: {
      assetType: "machine",
      assetId: machine.id,
      machineId: machine.id,
      codeValue: "QR-M-100",
      label: "Machine M-100"
    }
  });

  const instruction = await prisma.workInstruction.create({
    data: {
      machineId: machine.id,
      title: "Start-up Checklist"
    }
  });

  await prisma.instructionVersion.create({
    data: {
      workInstructionId: instruction.id,
      version: 3,
      status: InstructionVersionStatus.published,
      content: {
        steps: [
          { order: 1, text: "Verify machine guard position" },
          { order: 2, text: "Confirm pressure range" },
          { order: 3, text: "Run test cycle and verify output" }
        ]
      },
      approvedById: supervisor.id,
      publishedAt: new Date()
    }
  });

  return {
    operatorId: operator.id,
    supervisorId: supervisor.id,
    outsiderId: outsider.id,
    instructionId: instruction.id
  };
}

export async function disconnectSeedClient(): Promise<void> {
  await prisma.$disconnect();
}
