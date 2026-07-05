import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { ToolsRegistry } from './tools.registry';
import { CreateExpenseTool } from './create-expense.tool';
import { CreateIncomeTool } from './create-income.tool';
import { GetExpensesTool } from './get-expenses.tool';
import { GetBalanceTool } from './get-balance.tool';
import { GetInsightsTool } from './get-insights.tool';
import { UpdateBudgetTool } from './update-budget.tool';
import { CreateCategoryTool } from './create-category.tool';
import { GetCategoriesTool } from './get-categories.tool';
import { CreateSubcategoryTool } from './create-subcategory.tool';
import { GetSubcategoriesTool } from './get-subcategories.tool';
import { GetSessionsTool } from './get-sessions.tool';
import { SaveSessionTool } from './save-session.tool';
import { DeleteSessionTool } from './delete-session.tool';
import { CheckBudgetTool } from './check-budget.tool';
import { PhoneLookupTool } from './phone-lookup.tool';
import { GetDebtInsightsTool } from './get-debt-insights.tool';
import { RecommendDebtStrategyTool } from './recommend-debt-strategy.tool';

const TOOLS = [
  CreateExpenseTool,
  CreateIncomeTool,
  GetExpensesTool,
  GetBalanceTool,
  GetInsightsTool,
  UpdateBudgetTool,
  CreateCategoryTool,
  GetCategoriesTool,
  CreateSubcategoryTool,
  GetSubcategoriesTool,
  GetSessionsTool,
  SaveSessionTool,
  DeleteSessionTool,
  CheckBudgetTool,
  PhoneLookupTool,
  GetDebtInsightsTool,
  RecommendDebtStrategyTool,
];

@Module({
  imports: [SupabaseModule],
  providers: [...TOOLS, ToolsRegistry],
  exports: [ToolsRegistry, ...TOOLS],
})
export class ToolsModule {}
