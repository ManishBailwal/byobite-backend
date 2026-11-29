
import { PartialType } from '@nestjs/mapped-types';
import {
  IsOptional,
  IsString,
  IsNotEmpty,
} from 'class-validator';

import { CreateBiteDto } from './create-bite.dto.js';

export class UpdateBiteDto extends PartialType(CreateBiteDto) {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  hostId?: string;
}
