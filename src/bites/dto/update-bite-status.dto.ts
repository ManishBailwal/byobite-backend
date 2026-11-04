
import { IsEnum } from 'class-validator';
import { BiteStatus } from '../../generated/prisma/client.js';

export class UpdateBiteStatusDto {
  @IsEnum(BiteStatus)
  status: BiteStatus;
}
