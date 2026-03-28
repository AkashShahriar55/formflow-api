import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { User } from '../users/user.entity';
import { Subscription } from '../subscriptions/subscription.entity';
import { Form } from '../forms/form.entity';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(Subscription)
    private subscriptionRepository: Repository<Subscription>,
    @InjectRepository(Form)
    private formRepository: Repository<Form>,
  ) {}

  async getOverviewStats() {
    const totalUsers = await this.userRepository.count();
    const totalForms = await this.formRepository.count();

    const paidSubscriptions = await this.subscriptionRepository.count({
      where: { plan: In(['pro', 'business', 'starter', 'premium']) },
    });

    return {
      totalUsers,
      totalForms,
      paidSubscriptions,
      freeUsers: totalUsers - paidSubscriptions,
    };
  }

  async getAllUsers() {
    const users = await this.userRepository.find({
      select: ['id', 'email', 'name', 'plan', 'createdAt', 'isAdmin', 'isSuperAdmin'],
      order: { createdAt: 'DESC' },
    });

    // Add form counts
    const usersWithStats = await Promise.all(
      users.map(async (user) => {
        const formCount = await this.formRepository.count({ where: { userId: user.id } });
        return { ...user, formCount };
      }),
    );

    return usersWithStats;
  }

  async getUserDetails(userId: string) {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    const subscription = await this.subscriptionRepository.findOne({
      where: { userId },
    });

    const forms = await this.formRepository.find({
      where: { userId },
      select: ['id', 'title', 'status', 'responseCount', 'viewCount', 'createdAt'],
      order: { createdAt: 'DESC' },
    });

    return { user, subscription, forms };
  }

  async updateUserPlan(userId: string, newPlan: string) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    const subscription = await this.subscriptionRepository.findOne({ where: { userId } });

    if (user) {
      user.plan = newPlan as any;
      await this.userRepository.save(user);
    }

    if (subscription) {
      subscription.plan = newPlan as any;
      await this.subscriptionRepository.save(subscription);
    }

    return { success: true, user, subscription };
  }
}
