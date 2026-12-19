import { DataTypes, Model, Optional, Sequelize } from 'sequelize';

export type PolicyStatus = 'active' | 'expired' | 'cancelled' | 'pending';

export interface PolicyAttributes {
  id: string;
  status: PolicyStatus;
  expiryDate: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export type PolicyCreationAttributes = Optional<
  PolicyAttributes,
  'id' | 'createdAt' | 'updatedAt'
>;

export class Policy
  extends Model<PolicyAttributes, PolicyCreationAttributes>
  implements PolicyAttributes
{
  declare id: string;
  declare status: PolicyStatus;
  declare expiryDate: Date;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

export function initPolicyModel(sequelize: Sequelize): typeof Policy {
  Policy.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      status: {
        type: DataTypes.ENUM('active', 'expired', 'cancelled', 'pending'),
        allowNull: false,
      },
      expiryDate: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    {
      sequelize,
      tableName: 'policies',
      timestamps: true,
      indexes: [
        {
          name: 'policies_status_expiry_date_idx',
          fields: ['status', 'expiryDate'],
        },
      ],
    }
  );

  return Policy;
}

export default Policy;
