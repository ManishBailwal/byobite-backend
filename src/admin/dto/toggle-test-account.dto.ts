import { IsBoolean } from 'class-validator';

export class ToggleTestAccountDto {
  @IsBoolean()
  isTestAccount: boolean;
}