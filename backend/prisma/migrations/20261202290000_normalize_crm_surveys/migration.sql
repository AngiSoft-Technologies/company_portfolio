BEGIN;
CREATE TABLE crm."SurveyQuestion" (
  id text PRIMARY KEY,
  "surveyId" text NOT NULL REFERENCES crm."Survey"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "sourceKey" text,
  "sortOrder" integer NOT NULL DEFAULT 0,
  type text NOT NULL,
  label text NOT NULL,
  required boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX "SurveyQuestion_survey_source_key" ON crm."SurveyQuestion" ("surveyId","sourceKey");
CREATE INDEX "SurveyQuestion_survey_order_idx" ON crm."SurveyQuestion" ("surveyId","sortOrder");
CREATE TABLE crm."SurveyQuestionOption" (
  id text PRIMARY KEY,
  "questionId" text NOT NULL REFERENCES crm."SurveyQuestion"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "sortOrder" integer NOT NULL DEFAULT 0,
  value text NOT NULL
);
CREATE UNIQUE INDEX "SurveyQuestionOption_question_value_key" ON crm."SurveyQuestionOption" ("questionId",value);
CREATE INDEX "SurveyQuestionOption_question_order_idx" ON crm."SurveyQuestionOption" ("questionId","sortOrder");
CREATE TABLE crm."SurveyAnswer" (
  id text PRIMARY KEY,
  "responseId" text NOT NULL REFERENCES crm."SurveyResponse"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "questionId" text REFERENCES crm."SurveyQuestion"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  "answerKey" text NOT NULL,
  "valueType" text NOT NULL,
  "valueText" text
);
CREATE UNIQUE INDEX "SurveyAnswer_response_key_key" ON crm."SurveyAnswer" ("responseId","answerKey");
CREATE INDEX "SurveyAnswer_question_idx" ON crm."SurveyAnswer" ("questionId");
CREATE TABLE crm."SurveyAnswerSelection" (
  id text PRIMARY KEY,
  "answerId" text NOT NULL REFERENCES crm."SurveyAnswer"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "optionId" text REFERENCES crm."SurveyQuestionOption"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  "selectedText" text NOT NULL
);
CREATE INDEX "SurveyAnswerSelection_answer_idx" ON crm."SurveyAnswerSelection" ("answerId");
CREATE INDEX "SurveyAnswerSelection_option_idx" ON crm."SurveyAnswerSelection" ("optionId");

WITH source_questions AS (
  SELECT s.id AS survey_id,q.value,q.ordinality,
         count(*) OVER (PARTITION BY s.id,q.value->>'id') AS duplicate_source_key
  FROM crm."Survey" s CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(s.questions)='array' THEN s.questions ELSE '[]'::jsonb END
  ) WITH ORDINALITY q(value,ordinality)
)
INSERT INTO crm."SurveyQuestion" (id,"surveyId","sourceKey","sortOrder",type,label,required)
SELECT 'sq_'||survey_id||'_'||md5(coalesce(value->>'id','')||':'||ordinality::text),survey_id,
       CASE WHEN value->>'id' IS NULL OR duplicate_source_key>1 THEN NULL ELSE value->>'id' END,(ordinality-1)::integer,
       coalesce(value->>'type','text'),coalesce(value->>'label',''),coalesce((value->>'required')::boolean,false)
FROM source_questions;
INSERT INTO crm."SurveyQuestionOption" (id,"questionId","sortOrder",value)
SELECT 'sqo_'||q.id||'_'||o.ordinality,q.id,(o.ordinality-1)::integer,o.value #>> '{}'
FROM crm."Survey" s
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.questions)='array' THEN s.questions ELSE '[]'::jsonb END) WITH ORDINALITY source(value,ordinality)
JOIN crm."SurveyQuestion" q ON q."surveyId"=s.id AND q."sortOrder"=(source.ordinality-1)::integer
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(source.value->'options')='array' THEN source.value->'options' ELSE '[]'::jsonb END) WITH ORDINALITY o(value,ordinality)
ON CONFLICT ("questionId",value) DO NOTHING;

INSERT INTO crm."SurveyAnswer" (id,"responseId","questionId","answerKey","valueType","valueText")
SELECT 'sva_'||r.id||'_'||md5(answer.key),r.id,
       (SELECT q.id FROM crm."SurveyQuestion" q WHERE q."surveyId"=r."surveyId" AND (q."sourceKey"=answer.key OR q.label=answer.key) ORDER BY (q."sourceKey"=answer.key) DESC NULLS LAST LIMIT 1),
       answer.key,coalesce(jsonb_typeof(answer.value),'null'),
       CASE WHEN jsonb_typeof(answer.value)='array' THEN NULL ELSE answer.value::text END
FROM crm."SurveyResponse" r
CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(r.answers)='object' THEN r.answers ELSE '{}'::jsonb END) answer;
INSERT INTO crm."SurveyAnswerSelection" (id,"answerId","optionId","selectedText")
SELECT 'svas_'||a.id||'_'||o.ordinality,a.id,option_row.id,o.value #>> '{}'
FROM crm."SurveyResponse" r
JOIN crm."SurveyAnswer" a ON a."responseId"=r.id AND a."valueType"='array'
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(r.answers->a."answerKey")='array' THEN r.answers->a."answerKey" ELSE '[]'::jsonb END) WITH ORDINALITY o(value,ordinality)
LEFT JOIN crm."SurveyQuestionOption" option_row ON option_row."questionId"=a."questionId" AND option_row.value=o.value #>> '{}';

ALTER TABLE crm."Survey" DROP COLUMN questions;
ALTER TABLE crm."SurveyResponse" DROP COLUMN answers;
COMMIT;
