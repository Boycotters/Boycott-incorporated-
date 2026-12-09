import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2.95.0/cors";
import { streamChatCompletion, GatewayError } from "npm:@lovable.dev/ai-gateway@0.1.21";
import type {} from "../_shared/ai-gateway/models.d.ts";
import { z } from "npm:zod@3";

type AIAction = 
  | 'generate_survey' 
  | 'verify_content' 
  | 'recommend_tasks' 
  | 'moderate_content'
  | 'analyze_user'
  | 'generate_partnership'
  | 'generate_quiz'
  | 'generate_article'
  | 'chatbot'
  | 'fraud_detection'
  | 'sentiment_analysis'
  | 'learning_insights'
  | 'implementation_roadmap'
  | 'tts'
  | 'recognize_item'
  | 'evaluate_feedback'
  | 'replenish_surveys'
  | 'run_agent'
  | 'start_challenge'
  | 'submit_challenge';

interface AIRequest {
  action: AIAction;
  data: Record<string, any>;
  userId?: string;
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

async function checkRateLimit(userId: string | undefined, action: string): Promise<{ allowed: boolean; message?: string }> {
  if (!userId) return { allowed: true };
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await supabase.rpc('check_ai_rate_limit', {
    p_user_id: userId, p_action: action, p_limit_per_minute: 10
  });
  if (error) { console.error('Rate limit check error:', error); return { allowed: false, message: 'Please try again shortly.' }; }
  return data as { allowed: boolean; message?: string };
}

// Models with automatic fallback chain. Gemini is fast/cheap; OpenAI GPT-5 takes over on rate limit / credit issues.
const PRIMARY_MODEL = 'google/gemini-3-flash-preview';
const FALLBACK_MODEL = 'openai/gpt-5-mini';

type Message =
  | { role: 'system'; content: string }
  | { role: 'assistant'; content: string }
  | { role: 'user'; content: string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[] };
type FunctionTool = { type: 'function'; function: { name: string; description?: string; parameters: Record<string, unknown> } };

// The SDK authenticates server-side and consumes the provider stream to completion.
async function gatewayFetch(body: { model?: string; messages: Message[]; tools?: FunctionTool[]; tool_choice?: unknown; stream?: boolean }) {
  let messages = body.messages;
  const functionName = body.tools?.[0]?.function.name;
  if (functionName && body.tools) {
    messages = [...messages, { role: 'system', content: `Return ONLY a valid JSON object matching this schema. Do not include markdown fences. Schema: ${JSON.stringify(body.tools[0].function.parameters)}` }];
  }
  const fields = { messages, ...(functionName ? { response_format: { type: 'json_object' as const } } : {}) };
  const stream = body.model === 'openai/gpt-5'
    ? await streamChatCompletion({ ...fields, model: 'openai/gpt-5' })
    : body.model === 'openai/gpt-5-mini'
    ? await streamChatCompletion({ ...fields, model: 'openai/gpt-5-mini' })
    : body.model === 'google/gemini-3.1-pro-preview'
    ? await streamChatCompletion({ ...fields, model: 'google/gemini-3.1-pro-preview' })
    : await streamChatCompletion({ ...fields, model: 'google/gemini-3-flash-preview' });
  let content = '';
  for await (const event of stream) {
    if ('choices' in event) content += event.choices?.[0]?.delta?.content || '';
  }
  if (!content) throw new Error('The AI returned no content. Please try again.');
  return Response.json({ choices: [{ message: { content, ...(functionName ? { tool_calls: [{ function: { name: functionName, arguments: content } }] } : {}) } }] });
}

async function callAI(systemPrompt: string, userPrompt: string, useTools = false, tools?: FunctionTool[], stream = false, modelOverride?: string) {
  const response = await gatewayFetch({ model: modelOverride || PRIMARY_MODEL, messages: [
    { role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt },
  ], ...(useTools && tools ? { tools } : {}) });
  const result = await response.json();
  if (useTools) return JSON.parse(result.choices[0].message.content);
  return result.choices[0].message.content;
}

// ===== EXISTING HANDLERS =====

async function generateSurvey(data: any) {
  const randomSeed = Math.floor(Math.random() * 1000);
  const surveyStyles = ['conversational', 'professional', 'fun', 'quick', 'in-depth'];
  const randomStyle = surveyStyles[Math.floor(Math.random() * surveyStyles.length)];
  
  return await callAI(
    `You are an expert survey designer for a Zambian rewards app called Pesa Rewards. Generate engaging, relevant survey questions.`,
    `Generate a ${randomStyle} survey (Variation: ${randomSeed}):
- Task Type: ${data.taskType}
- User Level: ${data.userLevel}
- Category: ${data.category}
${data.previousAnswers ? `- Previous answers: ${data.previousAnswers.join(', ')}` : ''}
Create 4-5 UNIQUE questions.`,
    true,
    [{
      type: 'function',
      function: {
        name: 'create_survey',
        description: 'Create a structured survey',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            estimatedMinutes: { type: 'number' },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  question: { type: 'string' },
                  type: { type: 'string', enum: ['multiple_choice', 'scale', 'text'] },
                  options: { type: 'array', items: { type: 'string' } },
                  required: { type: 'boolean' }
                },
                required: ['id', 'question', 'type', 'required']
              }
            }
          },
          required: ['title', 'description', 'estimatedMinutes', 'questions']
        }
      }
    }]
  );
}

async function verifyContent(data: any) {
  return await callAI(
    `You are a content verification expert for a rewards platform.`,
    `Verify submission:\nRequirements: ${data.taskRequirements}\nType: ${data.type}\nContent: ${data.content}`,
    true,
    [{
      type: 'function',
      function: {
        name: 'verify_submission',
        description: 'Verify submission',
        parameters: {
          type: 'object',
          properties: {
            approved: { type: 'boolean' },
            confidence: { type: 'number' },
            reason: { type: 'string' },
            flags: { type: 'array', items: { type: 'string' } }
          },
          required: ['approved', 'confidence', 'reason']
        }
      }
    }]
  );
}

async function recommendTasks(data: any) {
  const randomSeed = Math.floor(Math.random() * 1000);
  const timeOfDay = new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening';
  
  return await callAI(
    `You are a personalized task recommendation engine for a Zambian rewards app.`,
    `Recommend tasks (Seed: ${randomSeed}, Time: ${timeOfDay}):
- Level: ${data.userLevel}, VIP: ${data.vipTier}
- Recent: ${data.completedCategories.join(', ') || 'None'}
- Interests: ${data.interests.join(', ') || 'General'}
Recommend 4-5 DIVERSE tasks.`,
    true,
    [{
      type: 'function',
      function: {
        name: 'recommend_tasks',
        description: 'Generate task recommendations',
        parameters: {
          type: 'object',
          properties: {
            recommendations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  category: { type: 'string' },
                  taskType: { type: 'string' },
                  reason: { type: 'string' },
                  pointsRange: { type: 'string' },
                  difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] }
                },
                required: ['category', 'taskType', 'reason', 'pointsRange', 'difficulty']
              }
            },
            dailyFocus: { type: 'string' }
          },
          required: ['recommendations', 'dailyFocus']
        }
      }
    }]
  );
}

async function moderateContent(data: any) {
  return await callAI(
    `You are a content moderation system.`,
    `Analyze this ${data.contentType}: "${data.content}"`,
    true,
    [{
      type: 'function',
      function: {
        name: 'moderate_content',
        description: 'Analyze content',
        parameters: {
          type: 'object',
          properties: {
            safe: { type: 'boolean' },
            issues: { type: 'array', items: { type: 'string' } },
            severity: { type: 'string', enum: ['none', 'low', 'medium', 'high'] },
            action: { type: 'string', enum: ['approve', 'flag_for_review', 'reject'] }
          },
          required: ['safe', 'issues', 'severity', 'action']
        }
      }
    }]
  );
}

async function analyzeUser(data: any) {
  return await callAI(
    `You are a user behavior analyst for personalization.`,
    `Analyze user:
- History: ${data.completionHistory.join(', ')}
- Streak: ${data.streakDays} days
- Categories: ${data.preferredCategories.join(', ')}`,
    true,
    [{
      type: 'function',
      function: {
        name: 'analyze_user',
        description: 'Analyze user behavior',
        parameters: {
          type: 'object',
          properties: {
            userType: { type: 'string' },
            strengths: { type: 'array', items: { type: 'string' } },
            suggestedChallenges: { type: 'array', items: { type: 'string' } },
            engagementTips: { type: 'array', items: { type: 'string' } },
            riskOfChurn: { type: 'string', enum: ['low', 'medium', 'high'] }
          },
          required: ['userType', 'strengths', 'suggestedChallenges', 'engagementTips', 'riskOfChurn']
        }
      }
    }]
  );
}

async function generatePartnership(data: any) {
  const randomSeed = Math.floor(Math.random() * 1000);
  const themes = ['trendy', 'classic', 'innovative', 'community-focused', 'lifestyle'];
  const randomTheme = themes[Math.floor(Math.random() * themes.length)];
  
  return await callAI(
    `You are a partnership specialist for a Zambian rewards app.`,
    `Create partnership task (Variation: ${randomSeed}, Theme: ${randomTheme}):
- Brand: ${data.brandCategory}
- Audience: ${data.targetAudience}
- Campaign: ${data.campaignType}`,
    true,
    [{
      type: 'function',
      function: {
        name: 'create_partnership_task',
        description: 'Create a partnership task',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            requirements: { type: 'array', items: { type: 'string' } },
            verificationMethod: { type: 'string', enum: ['url', 'screenshot', 'survey', 'timer'] },
            suggestedPoints: { type: 'number' },
            estimatedTime: { type: 'string' },
            callToAction: { type: 'string' }
          },
          required: ['title', 'description', 'requirements', 'verificationMethod', 'suggestedPoints', 'estimatedTime', 'callToAction']
        }
      }
    }]
  );
}

async function generateQuiz(data: any) {
  const randomSeed = Math.floor(Math.random() * 1000);
  return await callAI(
    `You are an expert quiz creator for a Zambian rewards app.`,
    `Create quiz (Variation: ${randomSeed}):
- Topic: ${data.topic}, Category: ${data.category}
- Difficulty: ${data.difficulty}, Questions: ${data.questionCount}
- Pass: ${data.passPercentage}%`,
    true,
    [{
      type: 'function',
      function: {
        name: 'create_quiz',
        description: 'Create a quiz',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            passPercentage: { type: 'number' },
            timePerQuestion: { type: 'number' },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  correctAnswer: { type: 'number' },
                  explanation: { type: 'string' }
                },
                required: ['id', 'question', 'options', 'correctAnswer']
              }
            }
          },
          required: ['title', 'description', 'passPercentage', 'timePerQuestion', 'questions']
        }
      }
    }]
  );
}

async function generateArticle(data: any) {
  const seed = Math.floor(Math.random() * 10000);
  return await callAI(
    `You are a Zambian editorial writer for Boycott Incorporated, a rewards app. You write short, useful, factual articles in a friendly modern Zambian voice.`,
    `Write a reading task article (variation ${seed}).
- Topic / task title: ${data.topic}
- Category: ${data.category || 'general'}
- Audience: Zambian users aged 16-35
- Length: 4 to 6 paragraphs (about 450-650 words), practical and specific.
Then create 3 comprehension questions that can ONLY be answered by someone who actually read the article.`,
    true,
    [{
      type: 'function',
      function: {
        name: 'create_article',
        description: 'Create a reading article with comprehension questions',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            readMinutes: { type: 'number' },
            paragraphs: { type: 'array', items: { type: 'string' } },
            keyTakeaways: { type: 'array', items: { type: 'string' } },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  correctAnswer: { type: 'number' },
                  explanation: { type: 'string' }
                },
                required: ['id', 'question', 'options', 'correctAnswer']
              }
            }
          },
          required: ['title', 'summary', 'readMinutes', 'paragraphs', 'questions']
        }
      }
    }]
  );
}

// ===== NEW AI MODEL HANDLERS =====

// Chatbot - conversational assistant
async function handleChatbot(data: { messages: Array<{ role: string; content: string }>; userContext?: any }) {
  const systemPrompt = `You are Boycott AI, the live assistant for Boycott Incorporated, a Zambian rewards and earning app.

You help users with:
- Understanding how to earn points from tasks, surveys, videos, games, and streaks
- Explaining VIP tiers, withdrawals, referrals, challenges, and app features
- Troubleshooting common user issues inside the app
- Broader questions outside the app such as productivity, business, technology, learning, writing, planning, and everyday knowledge

Rules:
- When the user asks about the app, answer precisely and practically.
- When the user asks broader questions, still answer clearly and confidently.
- If something is not knowable in real time, say that briefly instead of inventing facts.
- Keep answers concise, natural, and helpful.
- Use Zambian context or ZMW only when relevant.

${data.userContext ? `User context: Level ${data.userContext.level}, VIP: ${data.userContext.vipTier}, Points: ${data.userContext.totalPoints}, Streak: ${data.userContext.streak} days` : ''}`;

  const messages: Message[] = [{ role: 'system', content: systemPrompt }, ...data.messages.slice(-20).map(m => ({ role: m.role === 'assistant' ? 'assistant' as const : 'user' as const, content: safeStr(m.content, 4000) }))];

  // Try OpenAI GPT-5 first for richer answers, fall back to Gemini on rate-limit/credits
  const tryModel = async (model: string) => gatewayFetch({ model, messages });
  let response = await tryModel('openai/gpt-5');
  if (!response.ok && (response.status === 429 || response.status === 402)) {
    console.warn(`Chatbot: openai/gpt-5 returned ${response.status}, falling back to gemini-3-flash-preview`);
    response = await tryModel('google/gemini-3-flash-preview');
  }

  if (!response.ok) throw new Error(`AI Gateway error: ${response.status}`);
  const result = await response.json();
  return { reply: result.choices?.[0]?.message?.content || 'Sorry, I could not process that.' };
}

// Fraud Detection - analyze submissions for fraud
async function handleFraudDetection(data: { userId: string; submissionType: string; submissionData: any; userHistory?: any }) {
  return await callAI(
    `You are a fraud detection AI for a rewards platform. Analyze submissions for signs of fraud, bot activity, duplicate accounts, or gaming the system. Be thorough but fair. Consider patterns like:
- Impossible completion times
- Copy-pasted or generic responses
- GPS spoofing indicators
- Suspicious earning patterns
- Account age vs activity level`,
    `Analyze this submission for fraud:
- User ID: ${data.userId}
- Submission Type: ${data.submissionType}
- Data: ${JSON.stringify(data.submissionData)}
${data.userHistory ? `- User History: ${JSON.stringify(data.userHistory)}` : ''}

Provide a detailed fraud analysis.`,
    true,
    [{
      type: 'function',
      function: {
        name: 'fraud_analysis',
        description: 'Analyze submission for fraud',
        parameters: {
          type: 'object',
          properties: {
            riskScore: { type: 'number', description: 'Fraud risk score 0-100' },
            riskLevel: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
            isFraudulent: { type: 'boolean' },
            indicators: { type: 'array', items: { type: 'string' }, description: 'Fraud indicators found' },
            recommendation: { type: 'string', enum: ['approve', 'review', 'reject', 'ban'] },
            explanation: { type: 'string' },
            patterns: { type: 'array', items: { type: 'string' }, description: 'Suspicious patterns detected' }
          },
          required: ['riskScore', 'riskLevel', 'isFraudulent', 'indicators', 'recommendation', 'explanation']
        }
      }
    }]
  );
}

// Sentiment Analysis - analyze user feedback
async function handleSentimentAnalysis(data: { text: string; context?: string }) {
  return await callAI(
    `You are a sentiment analysis AI. Analyze text for emotional tone, satisfaction level, and actionable insights. Consider cultural context of Zambian users.`,
    `Analyze sentiment of this feedback:
"${data.text}"
${data.context ? `Context: ${data.context}` : ''}`,
    true,
    [{
      type: 'function',
      function: {
        name: 'analyze_sentiment',
        description: 'Analyze text sentiment',
        parameters: {
          type: 'object',
          properties: {
            sentiment: { type: 'string', enum: ['very_negative', 'negative', 'neutral', 'positive', 'very_positive'] },
            confidence: { type: 'number', description: '0-100' },
            emotions: { type: 'array', items: { type: 'string' }, description: 'Detected emotions' },
            keyTopics: { type: 'array', items: { type: 'string' } },
            satisfaction: { type: 'number', description: 'Satisfaction score 1-10' },
            actionItems: { type: 'array', items: { type: 'string' }, description: 'Suggested actions' },
            summary: { type: 'string' }
          },
          required: ['sentiment', 'confidence', 'emotions', 'keyTopics', 'satisfaction', 'summary']
        }
      }
    }]
  );
}

// Learning System - analyze user behavior patterns
async function handleLearningInsights(data: { userId: string; behaviorData: any }) {
  return await callAI(
    `You are a machine learning insights engine for a rewards platform. Analyze user behavior data to generate actionable insights for platform improvement. Focus on:
- User engagement patterns
- Feature usage optimization
- Retention improvement
- Personalization opportunities
- Revenue optimization suggestions`,
    `Analyze platform behavior data:
${JSON.stringify(data.behaviorData)}

Generate insights for platform self-improvement.`,
    true,
    [{
      type: 'function',
      function: {
        name: 'learning_insights',
        description: 'Generate learning insights',
        parameters: {
          type: 'object',
          properties: {
            engagementScore: { type: 'number', description: 'Overall engagement 0-100' },
            patterns: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  pattern: { type: 'string' },
                  frequency: { type: 'string' },
                  impact: { type: 'string', enum: ['low', 'medium', 'high'] },
                  suggestion: { type: 'string' }
                },
                required: ['pattern', 'frequency', 'impact', 'suggestion']
              }
            },
            retentionRisk: { type: 'string', enum: ['low', 'medium', 'high'] },
            optimizations: { type: 'array', items: { type: 'string' } },
            predictedActions: { type: 'array', items: { type: 'string' } },
            personalizedSuggestions: { type: 'array', items: { type: 'string' } }
          },
          required: ['engagementScore', 'patterns', 'retentionRisk', 'optimizations']
        }
      }
    }]
  );
}

// Implementation Roadmap & Cost Estimates
async function handleImplementationRoadmap(data: { feature: string; currentStack?: string; constraints?: string }) {
  return await callAI(
    `You are a technical project manager and architect. Generate detailed implementation roadmaps with realistic cost and time estimates for a mobile-first rewards app built with React, Supabase, and deployed on Lovable. Costs should be in USD and ZMW.`,
    `Create implementation roadmap for:
Feature: ${data.feature}
${data.currentStack ? `Current Stack: ${data.currentStack}` : 'Stack: React + Supabase + Lovable'}
${data.constraints ? `Constraints: ${data.constraints}` : ''}

Provide detailed phases, timelines, costs, and risks.`,
    true,
    [{
      type: 'function',
      function: {
        name: 'create_roadmap',
        description: 'Create implementation roadmap',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            totalEstimatedCostUSD: { type: 'number' },
            totalEstimatedCostZMW: { type: 'number' },
            totalTimeWeeks: { type: 'number' },
            phases: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  description: { type: 'string' },
                  durationWeeks: { type: 'number' },
                  costUSD: { type: 'number' },
                  tasks: { type: 'array', items: { type: 'string' } },
                  deliverables: { type: 'array', items: { type: 'string' } }
                },
                required: ['name', 'description', 'durationWeeks', 'costUSD', 'tasks', 'deliverables']
              }
            },
            risks: { type: 'array', items: { type: 'string' } },
            prerequisites: { type: 'array', items: { type: 'string' } },
            recommendations: { type: 'array', items: { type: 'string' } }
          },
          required: ['title', 'summary', 'totalEstimatedCostUSD', 'totalEstimatedCostZMW', 'totalTimeWeeks', 'phases', 'risks']
        }
      }
    }]
  );
}

// ===== AUTH HELPERS =====
const ADMIN_ACTIONS = new Set(['run_agent', 'generate_quiz', 'generate_article', 'fraud_detection', 'learning_insights', 'implementation_roadmap', 'moderate_content', 'generate_partnership']);
const PUBLIC_ACTIONS = new Set<string>([]);
const ALLOWED_MODELS = new Set(['google/gemini-3-flash-preview', 'google/gemini-3.1-pro-preview', 'openai/gpt-5', 'openai/gpt-5-mini', 'google/gemini-2.5-flash']);

function admin() { return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY); }

async function getCaller(req: Request): Promise<string | null> {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user.id;
}

async function isAdmin(userId: string) {
  const { data } = await admin().rpc('is_admin', { p_user_id: userId });
  return data === true;
}

function safeStr(v: unknown, max = 2000) { return String(v ?? '').slice(0, max); }

// ===== ITEM RECOGNITION (photo → AI) =====
async function recognizeItem(userId: string, data: any) {
  const taskId = safeStr(data.taskId, 64);
  const filePath = safeStr(data.filePath, 300);
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) throw new Error('Invalid task');
  if (!filePath.startsWith(`${userId}/`) || filePath.includes('..')) throw new Error('Invalid file');
  const sb = admin();
  const { data: task } = await sb.from('tasks').select('id,title,task_config,verification_type').eq('id', taskId).eq('is_active', true).maybeSingle();
  if (!task || task.verification_type !== 'image_recognition') throw new Error('Task not found');
  const item = (task.task_config as any)?.item || task.title;
  const { data: blob, error } = await sb.storage.from('task-proofs').download(filePath);
  if (error || !blob) throw new Error('Photo not found');
  if (blob.size > 6 * 1024 * 1024) throw new Error('Photo too large');
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  const dataUrl = `data:${blob.type || 'image/jpeg'};base64,${btoa(bin)}`;
  const res = await gatewayFetch({
    model: PRIMARY_MODEL,
    messages: [
      { role: 'system', content: 'You check photos for a rewards app. Be strict: reject screenshots of the internet, blank, blurry or unrelated photos.' },
      { role: 'user', content: [
        { type: 'text', text: `Does this photo clearly show: "${item}"? Answer with the tool.` },
        { type: 'image_url', image_url: { url: dataUrl } },
      ] },
    ],
    tools: [{ type: 'function', function: { name: 'verdict', parameters: { type: 'object', properties: {
      match: { type: 'boolean' }, confidence: { type: 'number' }, detected: { type: 'string' }, reason: { type: 'string' },
    }, required: ['match', 'confidence', 'detected', 'reason'] } } }],
    tool_choice: { type: 'function', function: { name: 'verdict' } },
  });
  if (!res.ok) throw new Error(`AI Gateway error: ${res.status}`);
  const j = await res.json();
  const v = JSON.parse(j.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments || '{}');
  const passed = v.match === true && Number(v.confidence) >= 0.6;
  await sb.from('task_verifications').insert({ user_id: userId, task_id: taskId, kind: 'image_recognition', passed, details: { ...v, item, filePath } });
  return { passed, item, detected: v.detected, reason: v.reason, confidence: v.confidence };
}

// ===== PRODUCT FEEDBACK (AI quality check) =====
async function evaluateFeedback(userId: string, data: any) {
  const taskId = safeStr(data.taskId, 64);
  const text = safeStr(data.text, 3000).trim();
  const rating = Math.round(Number(data.rating));
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) throw new Error('Invalid task');
  if (!(rating >= 1 && rating <= 5)) throw new Error('Rating must be 1-5');
  if (text.split(/\s+/).length < 15) return { passed: false, reason: 'Write at least 15 words.' };
  const sb = admin();
  const { data: task } = await sb.from('tasks').select('id,title,description,verification_type').eq('id', taskId).eq('is_active', true).maybeSingle();
  if (!task || task.verification_type !== 'feedback') throw new Error('Task not found');
  const v = await callAI(
    'You review product feedback for a Zambian rewards app. Pass genuine, specific, on-topic feedback. Fail spam, copy-paste, gibberish or off-topic text.',
    `Product / task: ${task.title}\n${task.description || ''}\nRating: ${rating}/5\nFeedback: """${text}"""`,
    true,
    [{ type: 'function', function: { name: 'feedback_verdict', parameters: { type: 'object', properties: {
      passed: { type: 'boolean' }, quality: { type: 'number' }, sentiment: { type: 'string' }, reason: { type: 'string' },
    }, required: ['passed', 'quality', 'sentiment', 'reason'] } } }],
  );
  const passed = v.passed === true && Number(v.quality) >= 5;
  await sb.from('task_verifications').insert({ user_id: userId, task_id: taskId, kind: 'feedback', passed, details: { ...v, rating, text } });
  return { passed, reason: v.reason, sentiment: v.sentiment };
}

// ===== SURVEY BANK REFRESH =====
async function replenishSurveys() {
  const sb = admin();
  await sb.from('survey_bank').update({ is_active: false }).lt('expires_at', new Date().toISOString());
  const { data: claimed } = await sb.rpc('claim_survey_refresh', { p: {} });
  if (claimed !== true) return { added: 0, skipped: true };
  const { data: recent } = await sb.from('survey_bank').select('title').order('created_at', { ascending: false }).limit(60);
  const avoid = (recent || []).map((r: any) => r.title).join('; ');
  const topics = ['mobile money', 'food & groceries', 'transport', 'music & entertainment', 'school & learning', 'jobs & side hustles', 'shopping habits', 'phones & internet', 'health & fitness', 'farming', 'fashion', 'banking & savings', 'sport', 'electricity & ZESCO', 'social media'];
  const pick = topics.sort(() => Math.random() - 0.5).slice(0, 8).join(', ');
  const out = await callAI(
    'You design short, engaging market-research surveys for Zambian users aged 16-35.',
    `Create 8 different surveys, one per topic: ${pick}. Each has 5 questions mixing multiple_choice (4 options), scale (1-5) and at most one text question. Titles must be unique and must not repeat any of: ${avoid}`,
    true,
    [{ type: 'function', function: { name: 'create_surveys', parameters: { type: 'object', properties: {
      surveys: { type: 'array', items: { type: 'object', properties: {
        title: { type: 'string' }, description: { type: 'string' }, category: { type: 'string' }, estimatedMinutes: { type: 'number' },
        questions: { type: 'array', items: { type: 'object', properties: {
          question: { type: 'string' }, type: { type: 'string', enum: ['multiple_choice', 'scale', 'text'] }, options: { type: 'array', items: { type: 'string' } },
        }, required: ['question', 'type'] } },
      }, required: ['title', 'description', 'category', 'questions'] } },
    }, required: ['surveys'] } } }],
  );
  const rows = (out?.surveys || []).filter((s: any) => s?.title && Array.isArray(s.questions) && s.questions.length >= 3).map((s: any) => ({
    title: safeStr(s.title, 140),
    title_key: safeStr(s.title, 140).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),
    description: safeStr(s.description, 400),
    category: safeStr(s.category, 40).toLowerCase() || 'general',
    estimated_minutes: Math.min(Math.max(Math.round(Number(s.estimatedMinutes) || 3), 1), 10),
    questions: s.questions.slice(0, 8).map((q: any, i: number) => ({
      id: `q${i + 1}`, question: safeStr(q.question, 300), type: ['multiple_choice', 'scale', 'text'].includes(q.type) ? q.type : 'scale',
      options: q.type === 'multiple_choice' ? (q.options || []).slice(0, 6).map((o: any) => safeStr(o, 80)) : undefined, required: true,
    })),
  }));
  if (!rows.length) return { added: 0 };
  const { data: ins } = await sb.from('survey_bank').upsert(rows, { onConflict: 'title_key', ignoreDuplicates: true }).select('id');
  return { added: ins?.length || 0 };
}

async function startPartnerSurvey(data: any) {
  const taskId = safeStr(data.taskId, 64);
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) throw new Error('Invalid survey');
  const sb = admin();
  const { data: existing } = await sb.from('survey_bank').select('*').eq('task_id', taskId).eq('is_active', true).gt('expires_at', new Date().toISOString()).maybeSingle();
  if (existing) return existing;
  const { data: task } = await sb.from('tasks').select('id,title,category,description').eq('id', taskId).eq('verification_type', 'survey').eq('is_active', true).eq('approval_status', 'approved').maybeSingle();
  if (!task) throw new Error('Survey not found');
  const generated = await generateSurvey({ taskType: task.title, category: task.category, userLevel: 1, previousAnswers: [] });
  const questions = (generated.questions || []).slice(0, 8).map((q: any, i: number) => ({ ...q, id: `q${i + 1}`, required: true }));
  if (questions.length < 3) throw new Error('Could not prepare survey');
  const row = { task_id: taskId, title: task.title, title_key: `task:${taskId}`, description: task.description, category: task.category || 'research', questions, estimated_minutes: 3, expires_at: new Date(Date.now() + 30 * 864e5).toISOString() };
  const { error } = await sb.from('survey_bank').upsert(row, { onConflict: 'title_key', ignoreDuplicates: true });
  if (error) throw error;
  const { data: saved } = await sb.from('survey_bank').select('*').eq('task_id', taskId).single();
  return saved;
}

// ===== SERVER-GRADED ARTICLES & QUIZZES =====
async function startChallenge(userId: string, data: any) {
  const taskId = safeStr(data.taskId, 64);
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) throw new Error('Invalid task');
  const sb = admin();
  const { data: task } = await sb.from('tasks').select('id,title,description,category,verification_type,quiz_data').eq('id', taskId).eq('is_active', true).maybeSingle();
  if (!task || !['article', 'quiz', 'timed_quiz'].includes(task.verification_type)) throw new Error('Task not found');
  const { data: existing } = await sb.from('task_challenges').select('id,content,required_seconds,time_limit_seconds,created_at')
    .eq('user_id', userId).eq('task_id', taskId).gt('expires_at', new Date().toISOString()).lt('attempts', 2)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (existing) return { challengeId: existing.id, kind: task.verification_type, ...existing.content, requiredSeconds: existing.required_seconds, timeLimitSeconds: existing.time_limit_seconds, startedAt: existing.created_at };

  let content: any; let questions: any[];
  if (task.verification_type === 'article') {
    const a = await generateArticle({ topic: task.title, category: task.category });
    questions = (a.questions || []).slice(0, 3);
    content = { title: a.title, summary: a.summary, paragraphs: (a.paragraphs || []).slice(0, 8), keyTakeaways: a.keyTakeaways || [] };
  } else {
    const custom = Array.isArray(task.quiz_data) ? task.quiz_data : [];
    if (custom.length) {
      questions = custom.slice(0, 10).map((q: any) => ({ question: q.question, options: q.options, correctAnswer: Number(q.correct_answer) }));
    } else {
      const qz = await generateQuiz({ topic: task.title, category: task.category, difficulty: 'medium', questionCount: 5, passPercentage: 60 });
      questions = (qz.questions || []).slice(0, 6);
    }
    content = { title: task.title, summary: task.description || '' };
  }
  questions = questions.filter((q: any) => q?.question && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(Number(q.correctAnswer)));
  if (questions.length < 2) throw new Error('Could not prepare this task, please try again');
  const publicQuestions = questions.map((q: any, i: number) => ({ id: `q${i + 1}`, question: safeStr(q.question, 400), options: q.options.slice(0, 6).map((o: any) => safeStr(o, 160)) }));
  const words = (content.paragraphs || []).join(' ').split(/\s+/).length;
  const requiredSeconds = task.verification_type === 'article' ? Math.min(Math.max(Math.round(words / 220 * 60 * 0.6), 40), 180) : 0;
  const timeLimitSeconds = task.verification_type === 'timed_quiz' ? publicQuestions.length * 20 : null;
  const full = { ...content, questions: publicQuestions };
  const { data: row, error } = await sb.from('task_challenges').insert({
    user_id: userId, task_id: taskId, content: full, answer_key: questions.map((q: any) => Number(q.correctAnswer)),
    required_seconds: requiredSeconds, time_limit_seconds: timeLimitSeconds,
  }).select('id,created_at').single();
  if (error) throw error;
  return { challengeId: row.id, kind: task.verification_type, ...full, requiredSeconds, timeLimitSeconds, startedAt: row.created_at };
}

async function submitChallenge(userId: string, data: any) {
  const id = safeStr(data.challengeId, 64);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid challenge');
  const answers = Array.isArray(data.answers) ? data.answers.slice(0, 10).map((n: any) => Math.round(Number(n))) : [];
  const sb = admin();
  const { data: c } = await sb.from('task_challenges').select('*').eq('id', id).eq('user_id', userId).maybeSingle();
  if (!c || new Date(c.expires_at) < new Date()) throw new Error('This task expired, please start again');
  if (c.attempts >= 2) return { passed: false, attemptsLeft: 0, reason: 'No attempts left. Start the task again later.' };
  const elapsed = (Date.now() - new Date(c.created_at).getTime()) / 1000;
  const { data: task } = await sb.from('tasks').select('verification_type').eq('id', c.task_id).single();
  await sb.from('task_challenges').update({ attempts: c.attempts + 1 }).eq('id', id).eq('attempts', c.attempts);
  if (elapsed < c.required_seconds) return { passed: false, attemptsLeft: 1 - c.attempts, reason: 'Finish reading the article first.' };
  if (c.time_limit_seconds && elapsed > c.time_limit_seconds + 15) return { passed: false, attemptsLeft: 0, reason: 'Time ran out.' };
  const key: number[] = c.answer_key;
  const correct = key.filter((k, i) => answers[i] === k).length;
  const need = task?.verification_type === 'article' ? Math.min(2, key.length) : Math.ceil(key.length * 0.6);
  const passed = correct >= need;
  await sb.from('task_verifications').insert({ user_id: userId, task_id: c.task_id, kind: task?.verification_type, passed, details: { correct, total: key.length, elapsed: Math.round(elapsed) } });
  if (passed) await sb.from('task_challenges').update({ expires_at: new Date().toISOString() }).eq('id', id);
  return { passed, correct, total: key.length, attemptsLeft: passed ? 0 : Math.max(0, 1 - c.attempts), reason: passed ? 'Verified' : `You got ${correct}/${key.length}. Need ${need}.` };
}

// ===== ADMIN AGENTS (real data → readable report, like the article writer) =====
const AGENT_BRIEFS: Record<string, string> = {
  recommend_tasks: 'Task Recommendation Engine: which task types and categories to publish more/less of, based on completions.',
  fraud_detection: 'Fraud Detection: spot suspicious earning, repeated proofs, odd transfer or withdrawal patterns. Name user ids when relevant.',
  chatbot: 'General assistant: answer the admin question using the data.',
  learning_insights: 'Behaviour Learning: engagement patterns, churn risk, what keeps users coming back.',
  sentiment_analysis: 'Sentiment Analysis: read recent survey text answers and product feedback; summarise mood and complaints.',
  moderate_content: 'Content Moderation: review recent text submissions/feedback for spam, abuse or policy issues.',
  generate_survey: 'Survey Generation: review the survey pool and suggest gaps. New surveys were just generated.',
  verify_content: 'Submission Verifier: review recent proofs and AI checks; pass/fail rates and what to tighten.',
  implementation_roadmap: 'Roadmap Planner: a phased plan for the admin request with costs in ZMW and timelines.',
  generate_partnership: 'Partnership Task Creator: draft ready-to-publish partner tasks (title, description, task type, points) for the request.',
  analyze_user: 'User Behaviour Analyzer: profile the user base or the named user and suggest personal nudges.',
};

async function collectSnapshot() {
  const sb = admin();
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  const [users, tasksDone, act, wd, tr, surveys, fb, ver, tasks, bank] = await Promise.all([
    sb.from('users').select('id', { count: 'exact', head: true }),
    sb.from('user_tasks').select('task_id,user_id,completed_at,proof_url').eq('status', 'completed').gte('completed_at', weekAgo).limit(500),
    sb.from('daily_activity_limits').select('user_id,total_points_earned,videos_watched,games_played,surveys_completed,regular_tasks_completed,ai_tasks_completed').eq('activity_date', today).limit(300),
    sb.from('withdrawals').select('user_id,points_amount,status,created_at').gte('created_at', weekAgo).limit(200),
    sb.from('point_transfers').select('sender_id,recipient_id,amount,status,created_at').gte('created_at', weekAgo).limit(200),
    sb.from('survey_responses').select('survey_title,responses,created_at').order('created_at', { ascending: false }).limit(25),
    sb.from('task_verifications').select('kind,passed,details,created_at').order('created_at', { ascending: false }).limit(40),
    sb.from('task_verifications').select('passed', { count: 'exact' }).gte('created_at', weekAgo).limit(1),
    sb.from('tasks').select('id,title,category,verification_type,is_active').eq('is_active', true).limit(300),
    sb.from('survey_bank').select('title,category,created_at').eq('is_active', true).order('created_at', { ascending: false }).limit(40),
  ]);
  const taskMap = new Map((tasks.data || []).map((t: any) => [t.id, t]));
  const byType: Record<string, number> = {}; const byUser: Record<string, number> = {}; const proofs: Record<string, number> = {};
  for (const ut of tasksDone.data || []) {
    const t: any = taskMap.get(ut.task_id); const k = `${t?.verification_type || '?'}:${t?.category || '?'}`;
    byType[k] = (byType[k] || 0) + 1; byUser[ut.user_id] = (byUser[ut.user_id] || 0) + 1;
    if (ut.proof_url) proofs[ut.proof_url] = (proofs[ut.proof_url] || 0) + 1;
  }
  const textAnswers = (surveys.data || []).flatMap((s: any) => (s.responses || []).map((r: any) => r.answer).filter((a: any) => typeof a === 'string' && a.length > 12)).slice(0, 40);
  return {
    totalUsers: users.count || 0,
    completionsLast7DaysByTypeCategory: byType,
    topEarnersLast7Days: Object.entries(byUser).sort((a, b) => b[1] - a[1]).slice(0, 10),
    reusedProofFiles: Object.entries(proofs).filter(([, n]) => n > 1),
    todayActivity: act.data || [],
    withdrawalsLast7Days: wd.data || [],
    transfersLast7Days: tr.data || [],
    recentSurveyTextAnswers: textAnswers,
    recentAIChecks: (fb.data || []).map((v: any) => ({ kind: v.kind, passed: v.passed, reason: v.details?.reason, text: v.details?.text?.slice?.(0, 200) })),
    aiChecksLast7Days: ver.count || 0,
    activeTaskTypes: (tasks.data || []).reduce((m: any, t: any) => { m[t.verification_type] = (m[t.verification_type] || 0) + 1; return m; }, {}),
    surveyPool: bank.data || [],
  };
}

async function runAgent(data: any) {
  const agent = safeStr(data.agent, 40);
  const prompt = safeStr(data.prompt, 1500) || 'Give me today\'s most useful report.';
  const model = ALLOWED_MODELS.has(data.model) ? data.model : undefined;
  let extra: any = null;
  if (agent === 'generate_survey') extra = await replenishSurveys();
  const snapshot = await collectSnapshot();
  const brief = AGENT_BRIEFS[agent] || AGENT_BRIEFS.chatbot;
  const report = await callAI(
    `You are an AI agent inside the admin dashboard of Boycott Incorporated, a Zambian rewards app. Role: ${brief}\nUse ONLY the live data provided. Write like a clear editorial article for a busy admin: specific numbers, plain words, no made-up figures. If data is thin, say so.`,
    `Admin request: ${prompt}\n\nLive data (JSON):\n${JSON.stringify(snapshot).slice(0, 24000)}${extra ? `\n\nAction just taken: ${JSON.stringify(extra)}` : ''}`,
    true,
    [{ type: 'function', function: { name: 'agent_report', parameters: { type: 'object', properties: {
      title: { type: 'string' }, summary: { type: 'string' },
      metrics: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'string' } }, required: ['label', 'value'] } },
      sections: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, body: { type: 'string' }, bullets: { type: 'array', items: { type: 'string' } } }, required: ['heading', 'body'] } },
      actions: { type: 'array', items: { type: 'object', properties: { action: { type: 'string' }, priority: { type: 'string', enum: ['high', 'medium', 'low'] } }, required: ['action', 'priority'] } },
    }, required: ['title', 'summary', 'sections', 'actions'] } } }],
    false,
    model,
  );
  return { ...report, agent, model: model || PRIMARY_MODEL, generatedAt: new Date().toISOString(), extra };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const RequestSchema = z.object({
      action: z.enum(['generate_survey','verify_content','recommend_tasks','moderate_content','analyze_user','generate_partnership','generate_quiz','generate_article','chatbot','fraud_detection','sentiment_analysis','learning_insights','implementation_roadmap','recognize_item','evaluate_feedback','replenish_surveys','run_agent','start_challenge','submit_challenge','start_partner_survey']),
      data: z.record(z.unknown()).default({}),
    });
    if (req.method !== 'POST') return new Response(JSON.stringify({ success:false, error:'Use POST' }), { status:405, headers:{...corsHeaders,'Content-Type':'application/json'} });
    const text = await req.text();
    if (text.length > 60000) return new Response(JSON.stringify({success:false,error:'Request too large'}), {status:413,headers:{...corsHeaders,'Content-Type':'application/json'}});
    let json: unknown;
    try { json=JSON.parse(text); } catch { return new Response(JSON.stringify({success:false,error:'Invalid JSON'}), {status:400,headers:{...corsHeaders,'Content-Type':'application/json'}}); }
    const parsed = RequestSchema.safeParse(json);
    if (!parsed.success) return new Response(JSON.stringify({success:false,error:'Invalid request'}), {status:400,headers:{...corsHeaders,'Content-Type':'application/json'}});
    const {action, data} = parsed.data;
    const userId = await getCaller(req);
    if (!userId) return new Response(JSON.stringify({success:false,error:'Please sign in'}), {status:401,headers:{...corsHeaders,'Content-Type':'application/json'}});
    if (ADMIN_ACTIONS.has(action) && !(await isAdmin(userId))) return new Response(JSON.stringify({success:false,error:'Admins only'}), {status:403,headers:{...corsHeaders,'Content-Type':'application/json'}});
    console.log(`AI Service: Processing "${action}"`);

    const rateLimitResult = await checkRateLimit(userId, 'all_ai_requests');
    if (!rateLimitResult.allowed) {
      return new Response(JSON.stringify({ 
        success: false, error: rateLimitResult.message || 'Rate limit exceeded.' 
      }), { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    let result;

    switch (action) {
      case 'generate_survey':
        result = await generateSurvey(data);
        break;
      case 'verify_content':
        result = await verifyContent(data);
        break;
      case 'recommend_tasks':
        result = await recommendTasks(data);
        break;
      case 'moderate_content':
        result = await moderateContent(data);
        break;
      case 'analyze_user':
        result = await analyzeUser(data);
        break;
      case 'generate_partnership':
        result = await generatePartnership(data);
        break;
      case 'generate_quiz':
        result = await generateQuiz(data);
        break;
      case 'generate_article':
        result = await generateArticle(data);
        break;
      case 'chatbot':
        result = await handleChatbot(data as any);
        break;
      case 'fraud_detection':
        result = await handleFraudDetection(data as any);
        break;
      case 'sentiment_analysis':
        result = await handleSentimentAnalysis(data as any);
        break;
      case 'learning_insights':
        result = await handleLearningInsights(data as any);
        break;
      case 'implementation_roadmap':
        result = await handleImplementationRoadmap(data as any);
        break;
      case 'recognize_item':
        result = await recognizeItem(userId, data);
        break;
      case 'evaluate_feedback':
        result = await evaluateFeedback(userId, data);
        break;
      case 'start_partner_survey':
        result = await startPartnerSurvey(data);
        break;
      case 'start_challenge':
        result = await startChallenge(userId, data);
        break;
      case 'submit_challenge':
        result = await submitChallenge(userId, data);
        break;
      case 'replenish_surveys':
        result = await replenishSurveys();
        break;
      case 'run_agent':
        result = await runAgent(data);
        break;
      default:
        throw new Error(`Unknown action: ${action}`);
    }

    console.log(`AI Service: "${action}" completed`);

    return new Response(JSON.stringify({ success: true, data: result }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('AI Service error:', error);
    const err = error as Error;
    if (error instanceof GatewayError) return new Response(JSON.stringify({success:false,error:error.httpStatus === 402 ? 'AI credits are exhausted.' : error.httpStatus === 429 ? 'AI is busy. Try again later.' : 'AI could not complete this request.',requestId:error.ids}), {status:error.httpStatus || 502,headers:{...corsHeaders,'Content-Type':'application/json'}});
    
    if (err.message?.includes('429')) {
      return new Response(JSON.stringify({ success: false, error: 'Rate limit exceeded. Please try again.' }), {
        status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (err.message?.includes('402')) {
      return new Response(JSON.stringify({ success: false, error: 'AI credits exhausted. Please add credits.' }), {
        status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: false, error: err.message || 'Unknown error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
