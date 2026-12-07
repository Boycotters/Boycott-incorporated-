import { useEffect, useState } from 'react';
import { 
  Brain, MessageCircle, Shield, BarChart3, BookOpen, Heart, 
  Map, Eye, Sparkles, CheckCircle2, Activity, Zap, RefreshCw,
  Search, FileText, TrendingUp, Radio
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { callAIService } from '@/components/task-verification/proofUpload';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface AIModel {
  id: string;
  name: string;
  description: string;
  icon: any;
  status: 'active' | 'training' | 'idle';
  category: string;
  accuracy: number;
  requestsToday: number;
  lastUsed: string;
  capabilities: string[];
  action?: string;
  model?: string;
}

const AI_MODELS: AIModel[] = [
  {
    id: 'task-recommender',
    name: 'Task Recommendation Engine',
    description: 'Personalized task suggestions based on user behavior, interests, VIP tier, and time of day.',
    icon: Sparkles,
    status: 'active',
    category: 'Personalization',
    accuracy: 92,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['User profiling', 'Interest matching', 'Difficulty scaling', 'Time-based suggestions'],
    action: 'recommend_tasks',
  },
  {
    id: 'fraud-detector',
    name: 'Fraud Detection System',
    description: 'Analyzes submissions for fraud, bot activity, GPS spoofing, and suspicious earning patterns.',
    icon: Shield,
    status: 'active',
    category: 'Security',
    accuracy: 95,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Anomaly detection', 'Pattern recognition', 'GPS validation', 'Bot detection', 'Risk scoring'],
    action: 'fraud_detection',
  },
  {
    id: 'chatbot',
    name: 'Boycott AI Chatbot',
    description: 'Conversational assistant for app support and broader real-time questions across work, learning, and everyday topics.',
    icon: MessageCircle,
    status: 'active',
    category: 'User Support',
    accuracy: 89,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Natural conversation', 'Context-aware', 'Multi-turn dialogue', 'User-specific advice'],
    action: 'chatbot',
  },
  {
    id: 'learning-system',
    name: 'Behavior Learning System',
    description: 'Learns from user patterns to improve platform features, predict churn, and optimize engagement.',
    icon: BookOpen,
    status: 'active',
    category: 'Analytics',
    accuracy: 87,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Pattern analysis', 'Churn prediction', 'Engagement optimization', 'Feature recommendations'],
    action: 'learning_insights',
  },
  {
    id: 'sentiment-analyzer',
    name: 'Sentiment Analysis',
    description: 'Analyzes user feedback and responses for emotional tone, satisfaction, and actionable insights.',
    icon: Heart,
    status: 'active',
    category: 'Feedback',
    accuracy: 91,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Emotion detection', 'Satisfaction scoring', 'Topic extraction', 'Action suggestions'],
    action: 'sentiment_analysis',
  },
  {
    id: 'content-moderator',
    name: 'Content Moderation AI',
    description: 'Automatically screens user submissions for policy violations, spam, and inappropriate content.',
    icon: Eye,
    status: 'active',
    category: 'Security',
    accuracy: 94,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Spam detection', 'Policy compliance', 'Content filtering', 'Auto-moderation'],
    action: 'moderate_content',
  },
  {
    id: 'survey-generator',
    name: 'Survey Generation Engine',
    description: 'Creates dynamic, personalized surveys based on user level, category, and previous answers.',
    icon: FileText,
    status: 'active',
    category: 'Content',
    accuracy: 90,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Dynamic questions', 'Adaptive difficulty', 'Category-aware', 'Zambian context'],
    action: 'generate_survey',
  },
  {
    id: 'content-verifier',
    name: 'Submission Verifier',
    description: 'AI-powered verification of task submissions including URLs, text responses, and survey answers.',
    icon: CheckCircle2,
    status: 'active',
    category: 'Verification',
    accuracy: 93,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['URL validation', 'Text analysis', 'Quality scoring', 'Confidence assessment'],
    action: 'verify_content',
  },
  {
    id: 'roadmap-planner',
    name: 'Implementation Roadmap',
    description: 'Generates detailed implementation plans with cost estimates, timelines, and risk assessments.',
    icon: Map,
    status: 'active',
    category: 'Planning',
    accuracy: 88,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Cost estimation', 'Timeline planning', 'Risk assessment', 'Phase breakdown'],
    action: 'implementation_roadmap',
  },
  {
    id: 'partnership-generator',
    name: 'Partnership Task Creator',
    description: 'Creates engaging brand partnership tasks tailored to Zambian audiences and campaign types.',
    icon: TrendingUp,
    status: 'active',
    category: 'Business',
    accuracy: 86,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Brand matching', 'Task design', 'Audience targeting', 'Campaign optimization'],
    action: 'generate_partnership',
  },
  {
    id: 'user-analyzer',
    name: 'User Behavior Analyzer',
    description: 'Deep analysis of individual user patterns for personalization and churn prevention.',
    icon: Activity,
    status: 'active',
    category: 'Analytics',
    accuracy: 90,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Behavior profiling', 'Strength identification', 'Challenge suggestions', 'Churn risk'],
    action: 'analyze_user',
  },
  {
    id: 'gpt5-reasoner', model: 'openai/gpt-5',
    name: 'GPT-5 Deep Reasoner',
    description: 'OpenAI GPT-5 model for complex reasoning, strategic planning, and high-stakes content review.',
    icon: Brain,
    status: 'active',
    category: 'Reasoning',
    accuracy: 96,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Multi-step reasoning', 'Strategy', 'Code review', 'Risk analysis'],
    action: 'chatbot',
  },
  {
    id: 'gpt5-mini-fast', model: 'openai/gpt-5-mini',
    name: 'GPT-5 Mini (Fast)',
    description: 'OpenAI GPT-5 Mini — fast, cost-efficient backbone for short replies and structured output.',
    icon: Zap,
    status: 'active',
    category: 'Fast LLM',
    accuracy: 92,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Low latency', 'Structured output', 'Classification', 'Cheap'],
    action: 'chatbot',
  },
  {
    id: 'gemini-3-pro', model: 'google/gemini-3.1-pro-preview',
    name: 'Gemini 3 Pro',
    description: 'Google Gemini 3.1 Pro — long-context, multimodal flagship for documents, images, and synthesis.',
    icon: Sparkles,
    status: 'active',
    category: 'Multimodal',
    accuracy: 95,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['1M+ token context', 'Image+text', 'Synthesis', 'Translation'],
    action: 'chatbot',
  },
  {
    id: 'gemini-3-flash', model: 'google/gemini-3-flash-preview',
    name: 'Gemini 3 Flash',
    description: 'Google Gemini 3 Flash — default high-throughput model powering most app AI features.',
    icon: Zap,
    status: 'active',
    category: 'Fast LLM',
    accuracy: 93,
    requestsToday: 0,
    lastUsed: 'Active',
    capabilities: ['Fast', 'Multimodal', 'Tool calling', 'Default'],
    action: 'chatbot',
  },


];

export function AIModelsPanel() {
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [testInput, setTestInput] = useState('');
  const [testResult, setTestResult] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  // Live AI activity feed (real-time)
  const [liveLogs, setLiveLogs] = useState<Array<{ id: string; action: string; created_at: string; user_id: string | null }>>([]);
  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase
        .from('ai_usage_logs')
        .select('id, action, created_at, user_id')
        .order('created_at', { ascending: false })
        .limit(40);
      if (active && data) setLiveLogs(data);
    })();
    const channel = supabase
      .channel('ai-usage-logs-rt')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ai_usage_logs' }, (payload) => {
        setLiveLogs((prev) => [payload.new as any, ...prev].slice(0, 50));
      })
      .subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
  }, []);

  const filteredModels = AI_MODELS.filter(m => 
    m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    m.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const categories = [...new Set(AI_MODELS.map(m => m.category))];

  const handleTestModel = async (model: AIModel) => {
    setTestResult(null);
    let result: any = null;
    const prompt = testInput.trim() || 'Run a live Boycott AI test with realistic user input.';

    setLoading(true);
    try {
      result = await callAIService('run_agent', { agent: model.action, prompt, model: model.model });
      setTestResult(result);
      toast.success('Report ready');
    } catch (err: any) {
      toast.error(err.message || 'Agent failed');
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active': return 'bg-green-500/10 text-green-600 border-green-500/20';
      case 'training': return 'bg-yellow-500/10 text-yellow-600 border-yellow-500/20';
      case 'idle': return 'bg-muted text-muted-foreground border-border';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="bg-gradient-to-br from-primary/10 to-primary/5 border-primary/20">
          <CardContent className="p-3 text-center">
            <Brain className="w-6 h-6 text-primary mx-auto mb-1" />
            <p className="text-xl font-bold">{AI_MODELS.length}</p>
            <p className="text-[10px] text-muted-foreground">AI Models</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-green-500/10 to-green-500/5 border-green-500/20">
          <CardContent className="p-3 text-center">
            <Zap className="w-6 h-6 text-green-500 mx-auto mb-1" />
            <p className="text-xl font-bold">{AI_MODELS.filter(m => m.status === 'active').length}</p>
            <p className="text-[10px] text-muted-foreground">Active</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-purple-500/10 to-purple-500/5 border-purple-500/20">
          <CardContent className="p-3 text-center">
            <BarChart3 className="w-6 h-6 text-purple-500 mx-auto mb-1" />
            <p className="text-xl font-bold">{categories.length}</p>
            <p className="text-[10px] text-muted-foreground">Categories</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-blue-500/10 to-blue-500/5 border-blue-500/20">
          <CardContent className="p-3 text-center">
            <Activity className="w-6 h-6 text-blue-500 mx-auto mb-1" />
            <p className="text-xl font-bold">
              {Math.round(AI_MODELS.reduce((sum, m) => sum + m.accuracy, 0) / AI_MODELS.length)}%
            </p>
            <p className="text-[10px] text-muted-foreground">Avg Accuracy</p>
          </CardContent>
        </Card>
      </div>

      {/* Live Activity Feed */}
      <Card className="border-primary/20">
        <CardHeader className="p-3 pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Radio className="w-4 h-4 text-green-500 animate-pulse" />
            Live AI Activity
            <Badge variant="outline" className="text-[10px] ml-auto">
              {liveLogs.length} recent
            </Badge>
          </CardTitle>
          <CardDescription className="text-[11px]">
            Real-time stream of every AI call across all models.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-3 pt-0">
          {liveLogs.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">
              No AI activity yet. Run a model to see it appear here live.
            </p>
          ) : (
            <ScrollArea className="h-44">
              <div className="space-y-1.5">
                {liveLogs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between gap-2 text-xs p-2 bg-muted/30 rounded-lg">
                    <div className="flex items-center gap-2 min-w-0">
                      <Sparkles className="w-3 h-3 text-primary shrink-0" />
                      <span className="font-medium truncate">{log.action}</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground shrink-0">
                      {new Date(log.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </CardContent>
      </Card>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search AI models..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Category Filters */}
      <div className="flex gap-2 flex-wrap">
        <Button
          variant={searchQuery === '' ? 'default' : 'outline'}
          size="sm"
          className="h-7 text-xs"
          onClick={() => setSearchQuery('')}
        >
          All
        </Button>
        {categories.map(cat => (
          <Button
            key={cat}
            variant={searchQuery === cat ? 'default' : 'outline'}
            size="sm"
            className="h-7 text-xs"
            onClick={() => setSearchQuery(searchQuery === cat ? '' : cat)}
          >
            {cat}
          </Button>
        ))}
      </div>

      {/* Model Cards */}
      <div className="grid gap-3 md:grid-cols-2">
        {filteredModels.map((model) => {
          const Icon = model.icon;
          const isSelected = selectedModel === model.id;

          return (
            <Card
              key={model.id}
              className={`cursor-pointer transition-all hover:shadow-md ${isSelected ? 'ring-2 ring-primary' : ''}`}
              onClick={() => setSelectedModel(isSelected ? null : model.id)}
            >
              <CardHeader className="p-3 pb-2">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <div className="bg-primary/10 p-2 rounded-lg">
                      <Icon className="w-4 h-4 text-primary" />
                    </div>
                    <div>
                      <CardTitle className="text-sm">{model.name}</CardTitle>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <Badge variant="outline" className="text-[9px] h-4 px-1">
                          {model.category}
                        </Badge>
                        <Badge className={`text-[9px] h-4 px-1 ${getStatusColor(model.status)}`}>
                          {model.status}
                        </Badge>
                      </div>
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-3 pt-0 space-y-2">
                <p className="text-[11px] text-muted-foreground leading-relaxed">{model.description}</p>
                
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted-foreground">Accuracy</span>
                  <Progress value={model.accuracy} className="h-1.5 flex-1" />
                  <span className="text-[10px] font-medium">{model.accuracy}%</span>
                </div>

                <div className="flex flex-wrap gap-1">
                  {model.capabilities.slice(0, 3).map(cap => (
                    <span key={cap} className="text-[9px] px-1.5 py-0.5 bg-muted rounded-full text-muted-foreground">
                      {cap}
                    </span>
                  ))}
                  {model.capabilities.length > 3 && (
                    <span className="text-[9px] px-1.5 py-0.5 bg-muted rounded-full text-muted-foreground">
                      +{model.capabilities.length - 3} more
                    </span>
                  )}
                </div>

                {/* Test Panel */}
                {isSelected && (
                  <div className="pt-2 border-t border-border space-y-2" onClick={(e) => e.stopPropagation()}>
                    <p className="text-[10px] font-medium text-primary">Runs on today's real app data</p>
                    <Textarea
                      placeholder={
                        model.action === 'chatbot' ? 'Ask Boycott AI anything...' :
                        model.action === 'generate_survey' ? 'Describe the survey topic or audience...' :
                        model.action === 'verify_content' ? 'Paste the content you want verified...' :
                        model.action === 'recommend_tasks' ? 'Type a user interest or earning goal...' :
                        model.action === 'moderate_content' ? 'Paste content to moderate...' :
                        model.action === 'analyze_user' ? 'Describe user behaviour to analyze...' :
                        model.action === 'generate_partnership' ? 'Describe a brand or target audience...' :
                        model.action === 'sentiment_analysis' ? 'Enter feedback text to analyze...' :
                        model.action === 'fraud_detection' ? 'Describe submission to check...' :
                        model.action === 'implementation_roadmap' ? 'Describe feature to plan...' :
                        'Enter test data...'
                      }
                      value={testInput}
                      onChange={(e) => setTestInput(e.target.value)}
                      className="text-xs min-h-[60px]"
                    />
                    <Button
                      size="sm"
                      className="w-full h-7 text-xs"
                      onClick={() => handleTestModel(model)}
                      disabled={loading}
                    >
                      {loading ? <RefreshCw className="w-3 h-3 animate-spin mr-1" /> : <Zap className="w-3 h-3 mr-1" />}
                      {loading ? 'Processing...' : 'Run on live data'}
                    </Button>
                    {testResult && (
                      <article className="bg-muted/40 p-3 rounded-lg space-y-2 max-h-96 overflow-y-auto text-xs">
                        <h4 className="font-semibold text-sm">{testResult.title}</h4>
                        <p className="text-muted-foreground">{testResult.summary}</p>
                        {!!testResult.metrics?.length && <div className="grid grid-cols-2 gap-1.5">{testResult.metrics.map((m: any, i: number) => <div key={i} className="bg-background rounded p-1.5"><p className="text-[10px] text-muted-foreground">{m.label}</p><p className="font-semibold">{m.value}</p></div>)}</div>}
                        {(testResult.sections || []).map((sec: any, i: number) => <section key={i} className="space-y-1"><h5 className="font-medium">{sec.heading}</h5><p>{sec.body}</p>{!!sec.bullets?.length && <ul className="list-disc pl-4">{sec.bullets.map((b: string, j: number) => <li key={j}>{b}</li>)}</ul>}</section>)}
                        {!!testResult.actions?.length && <div><h5 className="font-medium">Recommended actions</h5><ul className="space-y-1 mt-1">{testResult.actions.map((a: any, i: number) => <li key={i} className="flex gap-1.5"><Badge variant="outline" className="text-[9px] h-4 px-1">{a.priority}</Badge>{a.action}</li>)}</ul></div>}
                        <div className="flex items-center justify-between text-[10px] text-muted-foreground"><span>{testResult.model} · {new Date(testResult.generatedAt).toLocaleTimeString()}</span>
                          <Button size="sm" variant="ghost" className="h-6 text-[10px]" onClick={() => { const u = new SpeechSynthesisUtterance([testResult.title, testResult.summary, ...(testResult.sections||[]).map((x: any) => x.heading + '. ' + x.body)].join('. ')); speechSynthesis.cancel(); speechSynthesis.speak(u); }}>Read aloud</Button></div>
                      </article>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
