import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFoods1796337314755 implements MigrationInterface {
  name = 'CreateFoods1796337314755';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "food_categories" ("id" integer GENERATED ALWAYS AS IDENTITY NOT NULL, "code" text, "description" text NOT NULL, CONSTRAINT "UQ_9de9765c0a8ed485b99a9cc0cd4" UNIQUE ("description"), CONSTRAINT "PK_b7818b6140a91907d79e0aba514" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "measure_units" ("id" integer NOT NULL, "name" text NOT NULL, "abbreviation" text, CONSTRAINT "PK_ca27774047a517fac7c707f35e9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "food_portions" ("id" integer NOT NULL, "food_id" integer NOT NULL, "amount" double precision NOT NULL, "measure_unit_id" integer, "modifier" text, "portion_description" text, "gram_weight" double precision NOT NULL, "sequence_number" integer, "min_year_acquired" integer, CONSTRAINT "CHK_food_portions_gram_weight_positive" CHECK ("gram_weight" > 0), CONSTRAINT "PK_499dde8c7dc1ea36a1fbe0a53f6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_food_portions_food_id" ON "food_portions"  ("food_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "foods" ("fdc_id" integer NOT NULL, "description" text NOT NULL, "category_id" integer, "ndb_number" integer, "publication_date" date, "is_historical_reference" boolean NOT NULL DEFAULT false, "protein_conversion_factor" double precision, "calorie_factor_protein" double precision, "calorie_factor_fat" double precision, "calorie_factor_carbohydrate" double precision, CONSTRAINT "PK_5983350c8bc8709e22f7d3ab0c8" PRIMARY KEY ("fdc_id"))`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_foods_category_id" ON "foods"  ("category_id") `);
    // Fuzzy description search. Declared with synchronize: false on the entity.
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
    await queryRunner.query(
      `CREATE INDEX "IDX_foods_description_trgm" ON "foods" USING gin ("description" gin_trgm_ops)`,
    );
    await queryRunner.query(
      `CREATE TABLE "nutrients" ("id" integer NOT NULL, "number" text, "name" text NOT NULL, "unit_name" text NOT NULL, "rank" integer, CONSTRAINT "PK_05bf070f987b9f67ea7b5896855" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "food_nutrients" ("food_id" integer NOT NULL, "nutrient_id" integer NOT NULL, "amount" double precision NOT NULL, "min" double precision, "max" double precision, "median" double precision, "data_points" integer, "derivation_code" text, CONSTRAINT "PK_78fd507b8492025bf12715aef8e" PRIMARY KEY ("food_id", "nutrient_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_food_nutrients_nutrient_id" ON "food_nutrients"  ("nutrient_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "food_portions" ADD CONSTRAINT "FK_fdeef74a1c82393d5ea88623005" FOREIGN KEY ("food_id") REFERENCES "foods"("fdc_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "food_portions" ADD CONSTRAINT "FK_57c70e9ea9559bfb22b470ee200" FOREIGN KEY ("measure_unit_id") REFERENCES "measure_units"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "foods" ADD CONSTRAINT "FK_5152fefa8abc8a3bd6d284a404e" FOREIGN KEY ("category_id") REFERENCES "food_categories"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "food_nutrients" ADD CONSTRAINT "FK_7c960105e431756be7db048b8e9" FOREIGN KEY ("food_id") REFERENCES "foods"("fdc_id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "food_nutrients" ADD CONSTRAINT "FK_f99b5f8ba13110caf30ddec3640" FOREIGN KEY ("nutrient_id") REFERENCES "nutrients"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "food_nutrients" DROP CONSTRAINT "FK_f99b5f8ba13110caf30ddec3640"`,
    );
    await queryRunner.query(
      `ALTER TABLE "food_nutrients" DROP CONSTRAINT "FK_7c960105e431756be7db048b8e9"`,
    );
    await queryRunner.query(`ALTER TABLE "foods" DROP CONSTRAINT "FK_5152fefa8abc8a3bd6d284a404e"`);
    await queryRunner.query(
      `ALTER TABLE "food_portions" DROP CONSTRAINT "FK_57c70e9ea9559bfb22b470ee200"`,
    );
    await queryRunner.query(
      `ALTER TABLE "food_portions" DROP CONSTRAINT "FK_fdeef74a1c82393d5ea88623005"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_food_nutrients_nutrient_id"`);
    await queryRunner.query(`DROP TABLE "food_nutrients"`);
    await queryRunner.query(`DROP TABLE "nutrients"`);
    // pg_trgm is left installed on purpose: other objects may depend on it.
    await queryRunner.query(`DROP INDEX "public"."IDX_foods_description_trgm"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_foods_category_id"`);
    await queryRunner.query(`DROP TABLE "foods"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_food_portions_food_id"`);
    await queryRunner.query(`DROP TABLE "food_portions"`);
    await queryRunner.query(`DROP TABLE "measure_units"`);
    await queryRunner.query(`DROP TABLE "food_categories"`);
  }
}
