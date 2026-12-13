-- CreateTable
CREATE TABLE "DocumentBlob" (
    "id" UUID NOT NULL,
    "storageKey" VARCHAR(512) NOT NULL,
    "contentType" VARCHAR(127) NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentBlob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DocumentBlob_storageKey_key" ON "DocumentBlob"("storageKey");

-- Integrity constraints matching Document invariants
ALTER TABLE "DocumentBlob"
  ADD CONSTRAINT "DocumentBlob_size_positive_chk"
  CHECK ("size" > 0 AND octet_length("data") = "size");
