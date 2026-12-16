import { Controller, Get, Param } from '@nestjs/common';
import {
  getLatestTemplateById,
  getTemplateVersion,
  listCurrentTemplates,
  summarizeTemplate,
  type DecisionTemplate,
  type TemplateSummaryDto,
} from '@whatif/contracts';
import { DomainException } from '../../common/http-exception.filter';

const missing = () => new DomainException(404, 'NOT_FOUND', 'Template not found.');

/** Read-only template registry. Templates are published code, not user data, so there is no per-user scoping. */
@Controller('templates')
export class TemplatesController {
  @Get()
  list(): { templates: TemplateSummaryDto[] } {
    return { templates: listCurrentTemplates().map(summarizeTemplate) };
  }

  @Get(':templateId')
  latest(@Param('templateId') templateId: string): DecisionTemplate {
    const t = getLatestTemplateById(templateId);
    if (!t) throw missing();
    return t;
  }

  @Get(':templateId/versions/:version')
  version(@Param('templateId') templateId: string, @Param('version') version: string): DecisionTemplate {
    const t = getTemplateVersion(templateId, version);
    if (!t) throw missing();
    return t;
  }
}
